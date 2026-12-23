import { parseDocument, isMap, isSeq, LineCounter, type Document } from 'yaml';

export type Severity = 'error' | 'warning';
export type SpecFamily = 'swagger2' | 'openapi3' | 'asyncapi';
export type Obj = Record<string, any>;
export type Path = (string | number)[];

export interface Diagnostic {
  severity: Severity;
  message: string;
  line: number;
  col: number;
}

export interface EndpointSummary {
  method: string;
  path: string;
  summary: string;
  operationId: string;
  tags: string[];
  responses: string[];
}

export interface ContractAnalysis {
  family: SpecFamily | null;
  specVersion: string;
  diagnostics: Diagnostic[];
  endpoints: EndpointSummary[];
  /** Objeto parseado del contrato (para renderizar la documentación). */
  spec: Obj | null;
}

export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

const PARAM_IN: Record<SpecFamily, string[]> = {
  asyncapi: [],
  swagger2: ['path', 'query', 'header', 'formData', 'body'],
  openapi3: ['path', 'query', 'header', 'cookie'],
};

export function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Límites de seguridad: tamaño del texto y número de alias YAML (evita "bombas" de expansión). */
export const MAX_TEXT_BYTES = 2_000_000;
export const MAX_YAML_ALIASES = 100;

/** Claves que nunca se copian ni se leen de objetos: evitan contaminar prototipos. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Asigna una propiedad propia sin riesgo de tocar el prototipo. */
export function setOwn(target: Obj, key: string, value: unknown): void {
  if (UNSAFE_KEYS.has(key)) return;
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

/** Lee sólo propiedades propias (nunca heredadas de Object.prototype). */
export function getOwn(target: unknown, key: string): unknown {
  if (typeof target !== 'object' || target === null) return undefined;
  if (UNSAFE_KEYS.has(key)) return undefined;
  return Object.prototype.hasOwnProperty.call(target, key) ? (target as Obj)[key] : undefined;
}

/** Resuelve un JSON Pointer local ("#/components/schemas/Pet"). */
export function resolvePointer(root: unknown, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined;
  let cur: unknown = root;
  for (const raw of ref.slice(2).split('/')) {
    let key: string;
    try {
      key = decodeURIComponent(raw).replace(/~1/g, '/').replace(/~0/g, '~');
    } catch {
      return undefined;
    }
    cur = getOwn(cur, key);
    if (cur === undefined) return undefined;
  }
  return cur;
}

/** Sigue cadenas de $ref hasta un objeto. Devuelve undefined si alguna referencia no existe. */
export function resolveNode(node: unknown, root: unknown, depth = 0): Obj | undefined {
  if (!isObj(node) || depth > 10) return undefined;
  if (typeof node.$ref === 'string') return resolveNode(resolvePointer(root, node.$ref), root, depth + 1);
  return node;
}

/** Analiza el texto YAML/JSON de un contrato Swagger 2.0 u OpenAPI 3.x. Todo ocurre en memoria. */
export function analyzeContract(text: string): ContractAnalysis {
  const diagnostics: Diagnostic[] = [];
  const failed = (): ContractAnalysis => ({
    family: null,
    specVersion: '',
    diagnostics: sortDiagnostics(diagnostics),
    endpoints: [],
    spec: null,
  });

  if (text.trim() === '') {
    diagnostics.push({ severity: 'error', message: 'El documento está vacío.', line: 1, col: 1 });
    return failed();
  }
  if (text.length > MAX_TEXT_BYTES) {
    diagnostics.push({ severity: 'error', message: 'El documento supera 2 MB y no se analiza.', line: 1, col: 1 });
    return failed();
  }

  const lineCounter = new LineCounter();
  const doc: Document.Parsed = parseDocument(text, { prettyErrors: true, lineCounter });
  for (const e of doc.errors) diagnostics.push(fromYaml('error', `YAML: ${e.message}`, e.linePos));
  for (const w of doc.warnings) diagnostics.push(fromYaml('warning', `YAML: ${w.message}`, w.linePos));
  if (doc.errors.length > 0) return failed();

  let root: unknown;
  try {
    root = doc.toJS({ maxAliasCount: MAX_YAML_ALIASES });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'no se pudo convertir el documento';
    diagnostics.push({ severity: 'error', message: `YAML: ${msg}`, line: 1, col: 1 });
    return failed();
  }
  if (!isObj(root)) {
    diagnostics.push({ severity: 'error', message: 'La raíz del documento debe ser un objeto.', line: 1, col: 1 });
    return failed();
  }

  const push = (severity: Severity, message: string, path: Path) => {
    const { line, col } = locate(doc, lineCounter, path);
    diagnostics.push({ severity, message, line, col });
  };

  const family = detectFamily(root, push);
  if (!family) return failed();

  const specVersion = family === 'swagger2' ? '2.0' : family === 'asyncapi' ? String(root.asyncapi) : String(root.openapi);
  const is31 = specVersion.startsWith('3.1');
  const endpoints: EndpointSummary[] = [];

  // info
  const info = root.info;
  if (!isObj(info)) {
    push('error', 'Falta el bloque "info".', []);
  } else {
    if (typeof info.title !== 'string' || info.title.trim() === '') push('error', 'info.title es obligatorio.', ['info']);
    if (info.version === undefined || String(info.version).trim() === '') push('error', 'info.version es obligatorio.', ['info']);
  }

  // Campos propios de cada familia
  if (family === 'swagger2') {
    if (root.basePath !== undefined && (typeof root.basePath !== 'string' || !root.basePath.startsWith('/'))) {
      push('warning', 'basePath debe empezar por "/".', ['basePath']);
    }
    if (root.schemes !== undefined) {
      if (!Array.isArray(root.schemes)) push('error', 'schemes debe ser una lista.', ['schemes']);
      else
        root.schemes.forEach((s: unknown, i: number) => {
          if (!['http', 'https', 'ws', 'wss'].includes(String(s))) push('error', `Esquema no válido: "${String(s)}".`, ['schemes', i]);
        });
    }
    if (root.definitions !== undefined && !isObj(root.definitions)) push('error', 'definitions debe ser un objeto.', ['definitions']);
  } else if (family === 'openapi3') {
    if (root.servers !== undefined) {
      if (!Array.isArray(root.servers)) push('error', 'servers debe ser una lista.', ['servers']);
      else
        root.servers.forEach((s: unknown, i: number) => {
          if (!isObj(s) || typeof s.url !== 'string') push('error', 'Cada server necesita "url".', ['servers', i]);
        });
    }
    if (root.components !== undefined && !isObj(root.components)) push('error', 'components debe ser un objeto.', ['components']);
  }

  // AsyncAPI 2.x / 3.x: canales, operaciones, servidores y mensajes (sin "paths").
  if (family === 'asyncapi') {
    checkAsyncApi(root, specVersion, push);
    checkRefs(root, push);
    return { family, specVersion, diagnostics: sortDiagnostics(diagnostics), endpoints: [], spec: root };
  }

  // paths
  const paths = root.paths;
  if (!isObj(paths)) {
    const severity: Severity = family === 'swagger2' || !is31 ? 'error' : 'warning';
    push(severity, 'Falta "paths" (la lista de rutas).', []);
  } else {
    const seenIds = new Map<string, string>();

    for (const [p, item] of Object.entries(paths)) {
      const itemPath: Path = ['paths', p];
      if (!p.startsWith('/')) push('error', `La ruta "${p}" debe empezar por "/".`, itemPath);
      if (!isObj(item)) {
        push('error', `La ruta "${p}" debe ser un objeto.`, itemPath);
        continue;
      }

      const shared = collectParams(item.parameters, [...itemPath, 'parameters'], root, push);
      shared.entries.forEach((e) => checkParam(e, family, push));

      for (const method of HTTP_METHODS) {
        const op = item[method];
        if (op === undefined) continue;
        const label = `${method.toUpperCase()} ${p}`;
        const opPath: Path = ['paths', p, method];
        if (!isObj(op)) {
          push('error', `${label} debe ser un objeto.`, opPath);
          continue;
        }

        const own = collectParams(op.parameters, [...opPath, 'parameters'], root, push);
        own.entries.forEach((e) => checkParam(e, family, push));
        const combined = [...shared.entries, ...own.entries];
        const opaque = shared.opaque || own.opaque;

        // Parámetros de ruta: cada {nombre} de la plantilla debe estar declarado.
        if (!opaque) {
          const declared = new Set(combined.filter((e) => e.param.in === 'path').map((e) => String(e.param.name)));
          for (const m of p.matchAll(/\{([^}]+)\}/g)) {
            if (!declared.has(m[1])) {
              push('error', `La ruta "${p}" usa {${m[1]}} pero no hay un parámetro "in: path" con ese nombre.`, itemPath);
            }
          }
        }

        // Swagger 2.0 sólo admite un parámetro body por operación.
        const bodies = combined.filter((e) => e.param.in === 'body');
        if (bodies.length > 1) push('error', `${label} tiene más de un parámetro body.`, bodies[1].path);

        // Respuestas
        const responses = op.responses;
        const codes: string[] = [];
        if (!isObj(responses) || Object.keys(responses).length === 0) {
          push('error', `${label} necesita "responses" con al menos una respuesta.`, opPath);
        } else {
          for (const [code, resp] of Object.entries(responses)) {
            codes.push(code);
            const rPath: Path = [...opPath, 'responses', code];
            if (!isObj(resp)) push('error', `La respuesta ${code} de ${label} debe ser un objeto.`, rPath);
            else if (typeof resp.$ref !== 'string' && !resp.description) {
              push('error', `La respuesta ${code} de ${label} no tiene "description".`, rPath);
            }
          }
        }

        // OpenAPI 3.x: requestBody necesita content.
        if (family === 'openapi3' && op.requestBody !== undefined) {
          const rb = resolveNode(op.requestBody, root);
          if (rb && !isObj(rb.content)) push('error', `requestBody de ${label} necesita "content".`, [...opPath, 'requestBody']);
        }

        // operationId
        const operationId = typeof op.operationId === 'string' ? op.operationId : '';
        if (operationId) {
          const prev = seenIds.get(operationId);
          if (prev) push('error', `operationId duplicado "${operationId}" (ya usado en ${prev}).`, [...opPath, 'operationId']);
          else seenIds.set(operationId, label);
        } else {
          push('warning', `${label} no tiene operationId.`, opPath);
        }

        endpoints.push({
          method: method.toUpperCase(),
          path: p,
          summary: typeof op.summary === 'string' ? op.summary : '',
          operationId,
          tags: isStringArray(op.tags) ? op.tags : [],
          responses: codes,
        });
      }
    }
  }

  checkRefs(root, push);

  return { family, specVersion, diagnostics: sortDiagnostics(diagnostics), endpoints, spec: root };
}

function detectFamily(root: Obj, push: (s: Severity, m: string, p: Path) => void): SpecFamily | null {
  if (root.swagger !== undefined) {
    const v = String(root.swagger);
    if (v !== '2.0' && v !== '2') {
      push('error', `Versión de Swagger no soportada: "${v}". Use "2.0".`, ['swagger']);
      return null;
    }
    if (typeof root.swagger === 'number') push('warning', 'Escriba la versión entre comillas: swagger: "2.0".', ['swagger']);
    return 'swagger2';
  }
  if (root.openapi !== undefined) {
    const v = String(root.openapi);
    if (!/^3(\.\d+){0,2}$/.test(v)) {
      push('error', `Versión de OpenAPI no soportada: "${v}". Use 3.0.x o 3.1.x.`, ['openapi']);
      return null;
    }
    if (typeof root.openapi === 'number') push('warning', 'Escriba la versión entre comillas: openapi: "3.0.3".', ['openapi']);
    return 'openapi3';
  }
  if (root.asyncapi !== undefined) {
    const v = String(root.asyncapi);
    if (!/^[23](\.\d+){0,2}$/.test(v)) {
      push('error', `Versión de AsyncAPI no soportada: "${v}". Use 2.x o 3.x.`, ['asyncapi']);
      return null;
    }
    if (typeof root.asyncapi === 'number') push('warning', 'Escriba la versión entre comillas: asyncapi: "3.0.0".', ['asyncapi']);
    return 'asyncapi';
  }
  push('error', 'Falta "swagger: 2.0", "openapi: 3.x" o "asyncapi: 2.x/3.x" en la raíz del documento.', []);
  return null;
}

/** Reglas de AsyncAPI 2.x y 3.x: servidores como mapa, canales, operaciones (3.x) y mensajes. */
function checkAsyncApi(root: Obj, version: string, push: (s: Severity, m: string, p: Path) => void) {
  const v3 = version.startsWith('3');
  const comps: Obj = isObj(root.components) ? root.components : {};

  if (root.defaultContentType !== undefined && typeof root.defaultContentType !== 'string') {
    push('error', 'defaultContentType debe ser texto, por ejemplo "application/json".', ['defaultContentType']);
  }

  if (root.servers === undefined) {
    push('warning', 'No hay "servers" definidos.', []);
  } else if (!isObj(root.servers)) {
    push('error', 'servers debe ser un objeto (nombre → servidor) en AsyncAPI.', ['servers']);
  } else {
    for (const [name, raw] of Object.entries(root.servers)) {
      const p: Path = ['servers', name];
      if (!isObj(raw)) {
        push('error', `El servidor "${name}" debe ser un objeto.`, p);
        continue;
      }
      const srv = resolveNode(raw, root);
      if (!srv) continue; // la referencia rota la marca checkRefs
      if (typeof srv.host !== 'string' || srv.host.trim() === '') push('error', `El servidor "${name}" necesita "host".`, p);
      if (typeof srv.protocol !== 'string') push('error', `El servidor "${name}" necesita "protocol" (kafka, mqtt, ws…).`, p);
    }
  }

  if (root.channels === undefined) {
    push('warning', 'No hay "channels" definidos.', []);
  } else if (!isObj(root.channels)) {
    push('error', 'channels debe ser un objeto.', ['channels']);
  } else {
    for (const [name, raw] of Object.entries(root.channels)) {
      const p: Path = ['channels', name];
      if (!isObj(raw)) {
        push('error', `El canal "${name}" debe ser un objeto.`, p);
        continue;
      }
      const ch = resolveNode(raw, root);
      if (!ch) continue;
      if (v3 && ch.address !== undefined && typeof ch.address !== 'string') push('error', `El canal "${name}": address debe ser texto.`, [...p, 'address']);
      if (ch.messages !== undefined && !isObj(ch.messages)) push('error', `El canal "${name}": messages debe ser un objeto.`, [...p, 'messages']);
    }
  }

  if (v3 && root.operations !== undefined) {
    if (!isObj(root.operations)) {
      push('error', 'operations debe ser un objeto.', ['operations']);
    } else {
      for (const [name, raw] of Object.entries(root.operations)) {
        const p: Path = ['operations', name];
        if (!isObj(raw)) {
          push('error', `La operación "${name}" debe ser un objeto.`, p);
          continue;
        }
        const op = resolveNode(raw, root);
        if (!op) continue;
        if (op.action !== 'send' && op.action !== 'receive') push('error', `La operación "${name}" necesita action "send" o "receive".`, [...p, 'action']);
        if (op.channel === undefined) push('error', `La operación "${name}" necesita "channel".`, p);
      }
    }
  }

  if (isObj(comps.messages)) {
    for (const [name, raw] of Object.entries(comps.messages)) {
      const m = resolveNode(raw, root);
      if (m && m.payload === undefined) push('warning', `El mensaje "${name}" no tiene "payload".`, ['components', 'messages', name]);
    }
  }
}

interface ParamEntry {
  param: Obj;
  path: Path;
}

/** Devuelve los parámetros resueltos. `opaque` indica que hay $ref sin resolver (no se puede afirmar nada). */
function collectParams(
  list: unknown,
  base: Path,
  root: Obj,
  push: (s: Severity, m: string, p: Path) => void,
): { entries: ParamEntry[]; opaque: boolean } {
  const out = { entries: [] as ParamEntry[], opaque: false };
  if (list === undefined) return out;
  if (!Array.isArray(list)) {
    push('error', 'parameters debe ser una lista.', base);
    return out;
  }
  list.forEach((raw, i) => {
    const path: Path = [...base, i];
    const target = resolveNode(raw, root);
    if (target) {
      out.entries.push({ param: target, path });
    } else if (isObj(raw) && typeof raw.$ref === 'string') {
      out.opaque = true;
    } else {
      push('error', 'Parámetro inválido: debe ser un objeto.', path);
    }
  });
  return out;
}

function checkParam({ param, path }: ParamEntry, family: SpecFamily, push: (s: Severity, m: string, p: Path) => void) {
  const name = typeof param.name === 'string' ? param.name : '';
  if (!name) push('error', 'Parámetro sin "name".', path);
  const loc = String(param.in);
  if (!PARAM_IN[family].includes(loc)) {
    push('error', `"in" no válido: "${loc}". Valores permitidos: ${PARAM_IN[family].join(', ')}.`, [...path, 'in']);
    return;
  }
  if (loc === 'path' && param.required !== true) {
    push('error', `El parámetro de ruta "${name}" debe tener required: true.`, path);
  }
  if (family === 'swagger2') {
    if (loc === 'body') {
      if (!isObj(param.schema)) push('error', 'El parámetro body necesita "schema".', path);
    } else if (!param.type) {
      push('error', `El parámetro "${name}" necesita "type" en Swagger 2.0.`, path);
    }
  } else if (!param.schema && !param.content) {
    push('warning', `El parámetro "${name}" no tiene "schema".`, path);
  }
}

/** Recorre todo el documento y marca los $ref que apuntan a algo inexistente. */
function checkRefs(root: Obj, push: (s: Severity, m: string, p: Path) => void) {
  const seen = new Set<object>();
  const walk = (node: unknown, path: Path) => {
    if (Array.isArray(node)) {
      node.forEach((v, i) => walk(v, [...path, i]));
      return;
    }
    if (!isObj(node) || seen.has(node)) return;
    seen.add(node);
    for (const [k, v] of Object.entries(node)) {
      if (k === '$ref' && typeof v === 'string') {
        if (v.startsWith('#/') && resolvePointer(root, v) === undefined) {
          push('error', `Referencia no encontrada: ${v}`, [...path, '$ref']);
        }
      } else {
        walk(v, [...path, k]);
      }
    }
  };
  walk(root, []);
}

function fromYaml(severity: Severity, message: string, linePos: { line: number; col: number }[] | undefined): Diagnostic {
  const pos = linePos?.[0] ?? { line: 1, col: 1 };
  return { severity, message, line: pos.line, col: pos.col };
}

function sortDiagnostics(list: Diagnostic[]): Diagnostic[] {
  return [...list].sort((a, b) => a.line - b.line || a.col - b.col);
}

function isStringArray(v: unknown): v is string[] {
  return Array.isArray(v) && v.every((x) => typeof x === 'string');
}

/** Busca la línea/columna de una ruta dentro del AST para marcar el error en el editor. */
function locate(doc: Document.Parsed, lineCounter: LineCounter, path: Path): { line: number; col: number } {
  let node: unknown = doc.contents;
  let found: unknown = node;
  for (const key of path) {
    if (isMap(node)) {
      const pair = node.items.find((it) => String((it.key as { value?: unknown })?.value ?? it.key) === String(key));
      if (!pair) break;
      node = pair.value;
      found = pair.key;
    } else if (isSeq(node) && typeof key === 'number') {
      node = node.items[key];
      found = node;
    } else {
      break;
    }
  }
  const range = (found as { range?: [number, number, number] } | undefined)?.range;
  if (!range) return { line: 1, col: 1 };
  return lineCounter.linePos(range[0]);
}

/** Secciones del contrato que se pueden enlazar con el editor (operaciones, schemas, canales…). */
export interface Anchor {
  path: Path;
  line: number;
  col: number;
}

/** Posición exacta de cada clave y elemento de lista del contrato (en cualquier nivel), ordenadas por línea. */
export function collectAnchors(text: string): Anchor[] {
  const lineCounter = new LineCounter();
  const doc: Document.Parsed = parseDocument(text, { prettyErrors: false, lineCounter });
  if (doc.errors.length > 0) return [];
  const out: Anchor[] = [];
  const push = (path: Path, offset: number) => {
    const { line, col } = lineCounter.linePos(offset);
    out.push({ path, line, col });
  };
  const walk = (node: unknown, path: Path, depth: number) => {
    if (depth > 60 || typeof node !== 'object' || node === null) return;
    if (isMap(node)) {
      for (const pair of node.items) {
        const keyNode = pair.key as { value?: unknown; range?: [number, number, number] } | null;
        const key = keyNode && typeof keyNode === 'object' && 'value' in keyNode ? String(keyNode.value) : String(pair.key);
        const p: Path = [...path, key];
        if (keyNode?.range) push(p, keyNode.range[0]);
        walk(pair.value, p, depth + 1);
      }
    } else if (isSeq(node)) {
      node.items.forEach((item, i) => {
        const p: Path = [...path, i];
        const range = (item as { range?: [number, number, number] } | null)?.range;
        if (range) push(p, range[0]);
        walk(item, p, depth + 1);
      });
    }
  };
  walk(doc.contents, [], 0);
  return out.sort((a, b) => a.line - b.line || a.col - b.col);
}

/**
 * Claves de sección a probar, de la más específica a la más general.
 * Si un elemento no se muestra en la documentación, se usa el padre más cercano que sí aparece.
 */
export function anchorFallbacks(key: string): string[] {
  let path: unknown;
  try {
    path = JSON.parse(key);
  } catch {
    return [key];
  }
  if (!Array.isArray(path)) return [key];
  const out: string[] = [];
  for (let n = path.length; n >= 1; n--) out.push(JSON.stringify(path.slice(0, n)));
  return out;
}

/** Sección que contiene una línea (1-based): la última cuyo inicio está en o antes de esa línea. */
export function anchorForLine(anchors: Anchor[], line: number): Anchor | undefined {
  let found: Anchor | undefined;
  for (const a of anchors) {
    if (a.line <= line) found = a;
    else break;
  }
  return found;
}
