'use client';

import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import { HTTP_METHODS, isObj, resolveNode, type Obj, type SpecFamily } from '../lib/contract';
import { exampleValue } from '../lib/exampleValue';
import { anchorFallbacks } from '../lib/contract';

interface OpEntry {
  method: string;
  path: string;
  op: Obj;
  pathParams: unknown[];
}

interface TagGroup {
  name: string;
  description?: string;
  ops: OpEntry[];
}

interface MediaOption {
  mediaType: string;
  schema: unknown;
  example?: unknown;
}

/**
 * Documentación renderizada del contrato, con el mismo diseño de secciones que un visor OpenAPI.
 * Sólo se muestran funciones que realmente existen: no envía peticiones ni guarda credenciales.
 */
export default function ApiDocs({
  spec,
  family,
  focusKey,
  onSelect,
}: {
  spec: Obj | null;
  family: SpecFamily | null;
  /** Sección que debe mostrarse (la del cursor del editor). */
  focusKey?: string;
  /** Se llama con la sección pulsada, para mover el cursor del editor. */
  onSelect?: (key: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  // Sección pulsada en la documentación: el propio clic ya la abre o cierra.
  const clickedRef = useRef<string | null>(null);

  // Al cambiar la sección del cursor, la documentación se desplaza hasta ella y la resalta un momento.
  useEffect(() => {
    if (!focusKey || !rootRef.current) return;
    const clicked = clickedRef.current;
    clickedRef.current = null;
    if (clicked && anchorFallbacks(focusKey).includes(clicked)) return;
    const nodes = Array.from(rootRef.current.querySelectorAll<HTMLElement>('[data-anchor]'));
    const node = anchorFallbacks(focusKey).map((k) => nodes.find((n) => n.dataset.anchor === k)).find((n): n is HTMLElement => n !== undefined);
    if (!node) return;
    if (node instanceof HTMLDetailsElement) node.open = true;
    node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    node.classList.add('wv-flash');
    const timer = window.setTimeout(() => node.classList.remove('wv-flash'), 1400);
    return () => window.clearTimeout(timer);
  }, [focusKey]);

  function handleClick(e: ReactMouseEvent<HTMLDivElement>) {
    const node = (e.target as HTMLElement).closest<HTMLElement>('[data-anchor]');
    if (!node?.dataset.anchor) return;
    clickedRef.current = node.dataset.anchor;
    onSelect?.(node.dataset.anchor);
  }

  if (!spec || !family) {
    return <div className="docs-empty">Corrija los errores del contrato para ver la documentación.</div>;
  }

  const info: Obj = isObj(spec.info) ? spec.info : {};
  const servers = serversOf(spec, family);
  const isAsync = family === 'asyncapi';
  const groups = isAsync ? [] : collectGroups(spec);
  const comps: Obj = isObj(spec.components) ? spec.components : {};
  const schemas = family === 'swagger2' ? spec.definitions : comps.schemas;
  const schemaMap = isObj(schemas) ? schemas : undefined;
  const messageMap = isAsync && isObj(comps.messages) ? comps.messages : undefined;

  return (
    <div className="docs" ref={rootRef} onClick={handleClick}>
      <section className={isAsync ? 'docs-info async-info' : 'docs-info'}>
        <h2>{String(info.title ?? 'Sin título')}</h2>
        <div className="docs-meta">
          <span className="chip">
            {family === 'swagger2' ? 'Swagger 2.0' : family === 'asyncapi' ? `AsyncAPI ${String(spec.asyncapi)}` : `OpenAPI ${String(spec.openapi)}`}
          </span>
          {info.version !== undefined && <span className="chip">v{String(info.version)}</span>}
        </div>
        {isAsync && (
          <div className="docs-meta">
            {isObj(info.license) && info.license.name !== undefined && <span className="pill outline-orange">{String(info.license.name)}</span>}
            {typeof spec.defaultContentType === 'string' && <span className="pill outline-orange">{spec.defaultContentType.toUpperCase()}</span>}
          </div>
        )}
        {info.description && <p className="docs-desc">{String(info.description)}</p>}
        {!isAsync && servers.length > 0 && <ServerPicker servers={servers} />}
      </section>

      {isAsync && <AsyncServers spec={spec} />}
      {isAsync && <AsyncChannels spec={spec} />}

      {groups.map((g) => (
        <details key={g.name} className="tag-group" open>
          <summary>
            <h3>{g.name}</h3>
          </summary>
          <div className="tag-body">
            {g.description && <p className="muted">{g.description}</p>}
            {g.ops.map((o) => (
              <Operation key={`${o.method} ${o.path}`} entry={o} spec={spec} family={family} />
            ))}
          </div>
        </details>
      ))}

      {schemaMap && (
        <details className="tag-group schemas-section" open>
          <summary>
            <h3>{family === 'swagger2' ? 'Definiciones' : 'Schemas'}</h3>
          </summary>
          <div className="tag-body">
            {Object.entries(schemaMap).map(([name, s]) => (
              <SchemaRow
                key={name}
                name={name}
                schema={s}
                spec={spec}
                anchor={family === 'swagger2' ? ['definitions', name] : ['components', 'schemas', name]}
              />
            ))}
          </div>
        </details>
      )}

      {messageMap && (
        <details className="tag-group schemas-section" open>
          <summary>
            <h3>Mensajes</h3>
          </summary>
          <div className="tag-body">
            {Object.entries(messageMap).map(([name, raw]) => {
              const m = resolveNode(raw, spec);
              return (
                <details key={name} className="schema-row">
                  <summary>
                    <span className="sch-name">{name}</span>
                    <span className="chev" />
                    {m?.contentType !== undefined && <span className="sch-type">{String(m.contentType)}</span>}
                  </summary>
                  <div className="schema-tree">
                    <PayloadView payload={m?.payload} spec={spec} />
                  </div>
                </details>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
}

function ServerPicker({ servers }: { servers: string[] }) {
  return (
    <div className="server-picker">
      <div className="server-label">Servers</div>
      <div className="server-row">
        <div className="server-list">
          {servers.map((s) => (
            <div key={s} className="server-box" title={s}>
              {s}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Operation({ entry, spec, family }: { entry: OpEntry; spec: Obj; family: SpecFamily }) {
  const { method, path, op, pathParams } = entry;
  // Cada parámetro guarda su ruta exacta en el YAML (a nivel de ruta o de operación).
  const paramEntries = [
    ...pathParams.map((raw, i) => ({ raw, anchor: ['paths', path, 'parameters', i] })),
    ...(Array.isArray(op.parameters) ? op.parameters : []).map((raw: unknown, j: number) => ({ raw, anchor: ['paths', path, method, 'parameters', j] })),
  ]
    .map((e) => ({ p: resolveNode(e.raw, spec), anchor: e.anchor }))
    .filter((e): e is { p: Obj; anchor: string[] } => e.p !== undefined);
  const params = paramEntries.map((e) => e.p);
  const nonBody = paramEntries.filter((e) => e.p.in !== 'body');

  const consumes = family === 'swagger2' && Array.isArray(spec.consumes) && spec.consumes.length ? spec.consumes.map(String) : ['application/json'];
  const produces = family === 'swagger2' && Array.isArray(spec.produces) && spec.produces.length ? spec.produces.map(String) : ['application/json'];

  const bodyParam = family === 'swagger2' ? params.find((p) => p.in === 'body') : undefined;
  const requestBody = family === 'openapi3' ? resolveNode(op.requestBody, spec) : undefined;
  const requestOptions: MediaOption[] =
    family === 'swagger2'
      ? bodyParam
        ? consumes.map((mediaType) => ({ mediaType, schema: bodyParam.schema }))
        : []
      : requestBody && isObj(requestBody.content)
        ? mediaOptions(requestBody.content)
        : [];

  const responses: [string, unknown][] = isObj(op.responses) ? Object.entries(op.responses) : [];

  return (
    <details className={`op op-${method}`} data-anchor={JSON.stringify(['paths', path, method])}>
      <summary>
        <span className={`method m-${method}`}>{method.toUpperCase()}</span>
        <code className="op-path">{path}</code>
        <span className="op-summary">{op.summary ? String(op.summary) : ''}</span>
      </summary>

      <div className="op-body">
        {op.description && <p className="op-desc">{String(op.description)}</p>}

        {nonBody.length > 0 && (
          <>
            <div className="tabs-bar">
              <span className="tab-active">Parameters</span>
            </div>
            <table className="params">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                {nonBody.map(({ p, anchor }, i) => {
                  const schemaObj = isObj(p.schema) ? resolveNode(p.schema, spec) : undefined;
                  const def = p.default !== undefined ? p.default : schemaObj?.default;
                  const typeText = p.schema ? schemaLabel(p.schema) : String(p.type ?? '');
                  return (
                    <tr key={i} data-anchor={JSON.stringify(anchor)}>
                      <td className="p-name">
                        <div className="p-title">
                          {String(p.name)}
                          {p.required === true && <span className="req"> * required</span>}
                        </div>
                        <div className="p-type">{typeText}</div>
                        {constraintBadges(isObj(p.schema) ? { ...(schemaObj ?? {}), ...p.schema } : p).map((b) => (
                          <span key={b} className="cbadge">{b}</span>
                        ))}
                        <div className="p-in">({String(p.in)})</div>
                      </td>
                      <td>
                        {p.description && <div className="p-desc">{String(p.description)}</div>}
                        {def !== undefined && (
                          <>
                            <div className="p-default">
                              <em>Default value</em> : {String(def)}
                            </div>
                            <input className="p-input" readOnly value={String(def)} />
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}

        {requestOptions.length > 0 && (
          <>
            <h5 className="section-title">
              Request body {requestBody?.required === true || bodyParam?.required === true ? <span className="req">requerido</span> : null}
            </h5>
            <MediaBlock options={requestOptions} spec={spec} hint="Controls Content-Type header." />
          </>
        )}

        <h5 className="section-title">Responses</h5>
        <table className="responses">
          <thead>
            <tr>
              <th>Code</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            {responses.map(([code, raw]) => {
              const r = resolveNode(raw, spec);
              const options = r ? responseOptions(r, family, produces) : [];
              const headers = r && isObj(r.headers) ? Object.entries(r.headers) : [];
              return (
                <tr key={code} data-anchor={JSON.stringify(['paths', path, method, 'responses', code])}>
                  <td className="code-cell">
                    <code>{code}</code>
                  </td>
                  <td>
                    <div className="resp-desc">{r?.description ? String(r.description) : ''}</div>
                    {options.length > 0 && <MediaBlock options={options} spec={spec} hint="Controls Accept header." />}
                    {headers.length > 0 && <HeadersTable headers={headers} spec={spec} />}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function MediaBlock({ options, spec, hint }: { options: MediaOption[]; spec: Obj; hint: string }) {
  const [idx, setIdx] = useState(0);
  const [view, setView] = useState<'example' | 'schema'>('example');
  const opt = options[idx] ?? options[0];
  return (
    <div className="media-block">
      <div className="media-label">Media type</div>
      <select className="media-select" value={idx} onChange={(e) => setIdx(Number(e.target.value))}>
        {options.map((o, i) => (
          <option key={o.mediaType} value={i}>
            {o.mediaType}
          </option>
        ))}
      </select>
      <div className="hint">{hint}</div>
      <div className="example">
        <div className="ex-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'example'}
            disabled={view === 'example'}
            className="ex-tab"
            onClick={() => setView('example')}
          >
            Example Value
          </button>
          <span className="sep">|</span>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'schema'}
            disabled={view === 'schema'}
            className="ex-tab"
            onClick={() => setView('schema')}
          >
            Schema
          </button>
        </div>
        {view === 'example' ? (
          <JsonView value={opt.example !== undefined ? opt.example : exampleValue(opt.schema, spec)} />
        ) : (
          <div className="schema-tree">
            <SchemaBody schema={opt.schema} spec={spec} depth={0} />
          </div>
        )}
      </div>
    </div>
  );
}

function HeadersTable({ headers, spec }: { headers: [string, unknown][]; spec: Obj }) {
  return (
    <>
      <div className="headers-title">Headers:</div>
      <table className="headers">
        <thead>
          <tr>
            <th>Name</th>
            <th>Description</th>
            <th>Type</th>
          </tr>
        </thead>
        <tbody>
          {headers.map(([name, raw]) => {
            const h: Obj = resolveNode(raw, spec) ?? {};
            return (
              <tr key={name}>
                <td>
                  <code>{name}</code>
                </td>
                <td>
                  <span className="hdr-desc">{String(h.description ?? '')}</span>
                </td>
                <td>{h.schema ? schemaLabel(h.schema) : String(h.type ?? '')}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}

/** JSON con colores tipo visor OpenAPI: claves, cadenas, números y booleanos. */
function JsonView({ value }: { value: unknown }) {
  const text = JSON.stringify(value, null, 2) ?? 'null';
  const re = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    let cls = 'j-num';
    if (m[1] !== undefined) cls = m[2] !== undefined ? 'j-key' : 'j-str';
    else if (tok === 'true' || tok === 'false' || tok === 'null') cls = 'j-bool';
    out.push(
      <span key={m.index} className={cls}>
        {tok}
      </span>,
    );
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <pre className="json-block">{out}</pre>;
}


function mediaOptions(content: Obj): MediaOption[] {
  return Object.entries(content)
    .filter(([, m]) => isObj(m))
    .map(([mediaType, m]) => ({ mediaType, schema: m.schema, example: m.example }));
}

function responseOptions(r: Obj, family: SpecFamily, produces: string[]): MediaOption[] {
  if (family === 'swagger2') {
    return r.schema !== undefined ? produces.map((mediaType) => ({ mediaType, schema: r.schema })) : [];
  }
  return isObj(r.content) ? mediaOptions(r.content) : [];
}

/** Fila de schema de primer nivel (estilo "entradaAgregarMoto"). */
function SchemaRow({ name, schema, spec, anchor }: { name: string; schema: unknown; spec: Obj; anchor?: string[] }) {
  const target = resolveNode(schema, spec);
  return (
    <details className="schema-row" data-anchor={anchor ? JSON.stringify(anchor) : undefined}>
      <summary>
        <span className="sch-name">{name}</span>
        <span className="chev" />
        <span className="sch-type">{typeOf(target)}</span>
      </summary>
      <div className="schema-tree">
        <SchemaBody schema={schema} spec={spec} depth={0} base={anchor} />
      </div>
    </details>
  );
}

/** Contenido de un schema: campos si es objeto, elementos si es array, o nada si es primitivo. */
function SchemaBody({ schema, spec, depth, base }: { schema: unknown; spec: Obj; depth: number; base?: string[] }) {
  const target = resolveNode(schema, spec);
  if (!target) {
    return isObj(schema) && typeof schema.$ref === 'string' ? <div className="muted small">Referencia: {refName(schema.$ref)}</div> : null;
  }
  const fields = fieldsOf(target, spec);
  if (fields.length === 0) return null;
  // Una referencia ($ref) apunta a otro lugar del YAML: sus propiedades no tienen posición propia aquí.
  const ownBase = isObj(schema) && typeof schema.$ref === 'string' ? undefined : base;
  return (
    <ul className="field-list">
      {fields.map((f) => {
        const anchor = !ownBase
          ? undefined
          : target.type === 'array' && f.name === 'items'
            ? [...ownBase, 'items']
            : isObj(target.properties) && Object.prototype.hasOwnProperty.call(target.properties, f.name)
              ? [...ownBase, 'properties', f.name]
              : undefined;
        return <Field key={f.name} name={f.name} schema={f.schema} required={f.required} spec={spec} depth={depth} anchor={anchor} />;
      })}
    </ul>
  );
}

/** Un campo del schema. Se despliega si tiene hijos, descripción o ejemplo. */
function Field({ name, schema, required, spec, depth, anchor }: { name: string; schema: unknown; required: boolean; spec: Obj; depth: number; anchor?: string[] }) {
  const dataAnchor = anchor ? JSON.stringify(anchor) : undefined;
  const target = resolveNode(schema, spec);
  const own: Obj = isObj(schema) ? schema : {};
  const desc = own.description ?? target?.description;
  const example = own.example !== undefined ? own.example : target?.example;
  const encrypted = isEncrypted(own, target, desc);
  const badges = constraintBadges({ ...(target ?? {}), ...own });
  const hasChildren = depth < 4 && target !== undefined && fieldsOf(target, spec).length > 0;
  const expandable = hasChildren || desc !== undefined || example !== undefined;

  const head = (
    <>
      <span className="fh-name">
        {name}
        {required && <span className="star">*</span>}
      </span>
      
      {expandable && <span className="chev" />}
      <span className="fh-type">{typeOf(target ?? schema)}</span>
      {badges.map((b) => (
        <span key={b} className="cbadge">{b}</span>
      ))}
      {encrypted && <span className="enc-tag">Cifrado</span>}
    </>
  );

  if (!expandable) return <li className="field leaf" data-anchor={dataAnchor}><div className="field-head">{head}</div></li>;

  return (
    <li className="field" data-anchor={dataAnchor}>
      <details>
        <summary className="field-head">{head}</summary>
        <div className="field-body">
          {desc !== undefined && (
            <div className={encrypted ? 'fd-desc enc' : 'fd-desc'}>{String(desc)}</div>
          )}
          {example !== undefined && (
            <div className="fd-ex">
              Example=<b>{JSON.stringify(example)}</b>
            </div>
          )}
          <SchemaBody schema={schema} spec={spec} depth={depth + 1} base={anchor} />
        </div>
      </details>
    </li>
  );
}

/** Campos hijos de un schema (propiedades unidas con allOf, o "items" para arrays). */
function fieldsOf(target: Obj, spec: Obj): { name: string; schema: unknown; required: boolean }[] {
  if (target.type === 'array' || (target.items !== undefined && !target.properties)) {
    return target.items !== undefined ? [{ name: 'items', schema: target.items, required: false }] : [];
  }
  const { props, required } = flatten(target, spec);
  if (!props) return [];
  return Object.entries(props).map(([name, schema]) => ({ name, schema, required: required.includes(name) }));
}

/** Límites del schema como pastillas: "≤ 100 characters", "≥ 1", "≤ 10 items". */
function constraintBadges(s: Obj): string[] {
  const out: string[] = [];
  const num = (v: unknown) => typeof v === 'number';
  if (num(s.maxLength)) out.push(`≤ ${s.maxLength} characters`);
  if (num(s.minLength)) out.push(`≥ ${s.minLength} characters`);
  if (num(s.maximum)) out.push(`${s.exclusiveMaximum === true ? '<' : '≤'} ${s.maximum}`);
  else if (num(s.exclusiveMaximum)) out.push(`< ${s.exclusiveMaximum}`);
  if (num(s.minimum)) out.push(`${s.exclusiveMinimum === true ? '>' : '≥'} ${s.minimum}`);
  else if (num(s.exclusiveMinimum)) out.push(`> ${s.exclusiveMinimum}`);
  if (num(s.maxItems)) out.push(`≤ ${s.maxItems} items`);
  if (num(s.minItems)) out.push(`≥ ${s.minItems} items`);
  return out;
}

/**
 * Campo cifrado: extensión x-encrypted / x-cifrado, format "encrypted",
 * o una descripción que indique que el valor se debe descifrar.
 */
function isEncrypted(own: Obj, target: Obj | undefined, desc: unknown): boolean {
  const flag = (o: Obj | undefined) => !!o && (o['x-encrypted'] === true || o['x-cifrado'] === true || o.format === 'encrypted');
  if (flag(own) || flag(target)) return true;
  return typeof desc === 'string' && /descifr|cifrad|encript/i.test(desc);
}

function typeOf(target: unknown): string {
  if (!isObj(target)) return '';
  if (typeof target.type === 'string') return target.type;
  if (target.properties || target.allOf) return 'object';
  return '';
}

function schemaLabel(schema: unknown): string {
  if (!isObj(schema)) return '—';
  if (typeof schema.$ref === 'string') return refName(schema.$ref);
  if (schema.type === 'array') return `array<${schemaLabel(schema.items)}>`;
  let t = typeof schema.type === 'string' ? schema.type : schema.properties || schema.allOf ? 'object' : 'any';
  if (typeof schema.format === 'string') t += ` (${schema.format})`;
  return t;
}

function refName(ref: string): string {
  const parts = ref.split('/');
  return parts[parts.length - 1] ?? ref;
}

/** Une properties y allOf (sigue $ref) para mostrar todos los campos de un objeto. */
function flatten(schema: Obj, spec: Obj, depth = 0): { props: Obj | undefined; required: string[] } {
  let props: Obj = {};
  let required: string[] = [];
  if (depth > 5) return { props: undefined, required };
  if (isObj(schema.properties)) props = { ...props, ...schema.properties };
  if (Array.isArray(schema.required)) required = [...required, ...schema.required.map(String)];
  if (Array.isArray(schema.allOf)) {
    for (const part of schema.allOf) {
      const r = resolveNode(part, spec);
      if (!r) continue;
      const f = flatten(r, spec, depth + 1);
      props = { ...props, ...(f.props ?? {}) };
      required = [...required, ...f.required];
    }
  }
  return { props: Object.keys(props).length ? props : undefined, required };
}

function serversOf(spec: Obj, family: SpecFamily): string[] {
  if (family === 'asyncapi') {
    if (!isObj(spec.servers)) return [];
    return Object.values(spec.servers)
      .map((raw) => resolveNode(raw, spec))
      .filter((srv): srv is Obj => srv !== undefined)
      .map((srv) => `${String(srv.protocol ?? '')}://${String(srv.host ?? '')}`);
  }
  if (family === 'openapi3') {
    return Array.isArray(spec.servers) ? spec.servers.filter(isObj).map((s) => String(s.url)) : [];
  }
  const host = typeof spec.host === 'string' ? spec.host : '';
  const base = typeof spec.basePath === 'string' ? spec.basePath : '';
  const schemes: string[] = Array.isArray(spec.schemes) && spec.schemes.length ? spec.schemes.map(String) : [''];
  if (!host) return base ? [base] : [];
  return schemes.map((s) => `${s ? `${s}:` : ''}//${host}${base}`);
}

/** Servidores de AsyncAPI como tarjetas: URL, versión del protocolo, seguridad y bindings. */
function AsyncServers({ spec }: { spec: Obj }) {
  if (!isObj(spec.servers)) return null;
  const entries = Object.entries(spec.servers)
    .map(([name, raw]) => ({ name, srv: resolveNode(raw, spec) }))
    .filter((x): x is { name: string; srv: Obj } => x.srv !== undefined);
  if (entries.length === 0) return null;

  return (
    <details className="tag-group" open>
      <summary>
        <h3>Servers</h3>
      </summary>
      <div className="tag-body">
        {entries.map(({ name, srv }) => {
          const protocol = String(srv.protocol ?? '');
          const security = Array.isArray(srv.security) ? srv.security.map((r: unknown) => resolveNode(r, spec)).filter((x): x is Obj => x !== undefined) : [];
          const bindings = isObj(srv.bindings) ? Object.entries(srv.bindings) : [];
          return (
            <div key={name} className="srv-card">
              <div className="srv-head">
                <code className="srv-url">{`${protocol}://${String(srv.host ?? '')}`}</code>
                {srv.protocolVersion !== undefined && <span className="pill teal">{`${protocol} ${String(srv.protocolVersion)}`}</span>}
                <span className="pill blue">{name}</span>
              </div>
              {srv.description !== undefined && <p className="srv-desc">{String(srv.description)}</p>}
              {security.length > 0 && (
                <div className="srv-sec">
                  <div className="muted small">Security:</div>
                  {security.map((sc, i) => {
                    const [kind, detail] = securityLabel(sc);
                    return (
                      <div key={i} className="sec-row">
                        <span className="sec-type">{kind}</span>
                        {detail && <span className="pill blue">{detail}</span>}
                        {sc.description !== undefined && <span className="muted small"> {String(sc.description)}</span>}
                      </div>
                    );
                  })}
                </div>
              )}
              {bindings.map(([proto, b]) => (
                <details key={proto} className="bind-box">
                  <summary>
                    <span>Server specific information</span>
                    <span className="pill teal">{proto.toUpperCase()}</span>
                    <span className="chev" />
                    <span className="muted">Object</span>
                  </summary>
                  <div className="bind-body">
                    <ExtensionView value={b} />
                  </div>
                </details>
              ))}
            </div>
          );
        })}
      </div>
    </details>
  );
}

function securityLabel(sc: Obj): [string, string] {
  const t = String(sc.type ?? '');
  if (t === 'userPassword') return ['HTTP', 'SCHEME: BASIC'];
  if (t === 'http') return ['HTTP', `SCHEME: ${String(sc.scheme ?? '').toUpperCase()}`];
  if (t === 'apiKey') return ['API KEY', sc.in !== undefined ? `IN: ${String(sc.in).toUpperCase()}` : ''];
  if (t === 'oauth2') return ['OAUTH2', ''];
  return [t || 'SEGURIDAD', ''];
}

/** Propiedades de extensiones y bindings: cada clave con su tipo y, si es un valor fijo, "Constant value". */
function ExtensionView({ value }: { value: unknown }) {
  if (!isObj(value)) return <JsonView value={value} />;
  return (
    <div className="ext-list">
      {Object.entries(value).map(([k, v]) => (
        <details key={k} className="ext-card" open>
          <summary>
            <em className="ext-name">{k}</em>
            <span className="ext-type">{extTypeLabel(v)}</span>
            <span className="chev" />
          </summary>
          <div className="ext-body">
            {isObj(v) ? (
              <ExtensionView value={v} />
            ) : Array.isArray(v) ? (
              <JsonView value={v} />
            ) : (
              <>
                <span className="rules-tag">Rules</span>
                <div className="const-box">
                  Constant value: <b className="const-val">{JSON.stringify(v)}</b>
                </div>
              </>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

function extTypeLabel(v: unknown): string {
  if (typeof v === 'string') return 'String';
  if (typeof v === 'number') return 'Number';
  if (typeof v === 'boolean') return 'Boolean';
  if (Array.isArray(v)) return 'Array';
  if (v === null) return 'Null';
  return 'Object';
}

interface AsyncCard {
  key: string;
  channelKey: string;
  kind: 'send' | 'receive' | 'channel';
  label: string;
  address: string;
  ch: Obj;
  op?: Obj;
  opId: string;
  desc: string;
}

interface AsyncMessage {
  id: string;
  name: string;
  title?: string;
  description?: string;
  contentType?: string;
  payload: unknown;
  headers: unknown;
}

/** Operaciones de AsyncAPI: una tarjeta por canal y acción (SEND/RECEIVE en 3.x, PUBLISH/SUBSCRIBE en 2.x). */
function AsyncChannels({ spec }: { spec: Obj }) {
  const channels: Obj = isObj(spec.channels) ? spec.channels : {};
  const operations: Obj = isObj(spec.operations) ? spec.operations : {};
  const v3 = String(spec.asyncapi).startsWith('3');
  const cards: AsyncCard[] = [];

  for (const [name, raw] of Object.entries(channels)) {
    const ch = resolveNode(raw, spec);
    if (!ch) continue;
    const address = typeof ch.address === 'string' ? ch.address : name;
    const desc = ch.description ? String(ch.description) : '';

    if (v3) {
      const ops = Object.values(operations)
        .filter(isObj)
        .filter((o) => resolveNode(o.channel, spec) === ch);
      if (ops.length === 0) cards.push({ key: name, channelKey: name, kind: 'channel', label: 'CANAL', address, ch, opId: name, desc });
      ops.forEach((o, i) => {
        const kind = o.action === 'send' ? 'send' : 'receive';
        const opId = typeof o.operationId === 'string' ? o.operationId : `${name}.${kind === 'send' ? 'publish' : 'subscribe'}`;
        cards.push({
          key: `${name}-${i}`,
          channelKey: name,
          kind,
          label: kind === 'send' ? 'SEND' : 'RECEIVE',
          address,
          ch,
          op: o,
          opId,
          desc: o.summary ? String(o.summary) : desc,
        });
      });
    } else {
      const pub = resolveNode(ch.publish, spec);
      const sub = resolveNode(ch.subscribe, spec);
      if (pub) cards.push({ key: `${name}-pub`, channelKey: name, kind: 'send', label: 'PUBLISH', address, ch, op: pub, opId: `${name}.publish`, desc });
      if (sub) cards.push({ key: `${name}-sub`, channelKey: name, kind: 'receive', label: 'SUBSCRIBE', address, ch, op: sub, opId: `${name}.subscribe`, desc });
      if (!pub && !sub) cards.push({ key: name, channelKey: name, kind: 'channel', label: 'CANAL', address, ch, opId: name, desc });
    }
  }

  if (cards.length === 0) return <div className="docs-empty">No hay canales definidos.</div>;

  return (
    <details className="tag-group" open>
      <summary>
        <h3>Operations</h3>
      </summary>
      <div className="tag-body">
        {cards.map((c) => (
          <AsyncOp key={c.key} card={c} spec={spec} />
        ))}
      </div>
    </details>
  );
}

function AsyncOp({ card, spec }: { card: AsyncCard; spec: Obj }) {
  const { kind, label, address, ch, op, opId, desc } = card;
  const badge = kind === 'send' ? 'a-send' : kind === 'receive' ? 'a-recv' : 'a-chan';
  const messages = readMessages(ch, op, spec);
  const serverNames = Array.isArray(ch.servers)
    ? ch.servers.map((r: unknown) => (isObj(r) && typeof r.$ref === 'string' ? refName(r.$ref) : '')).filter((n: string) => n !== '')
    : [];
  const extensions = Object.entries(ch).filter(([k]) => k.startsWith('x-'));
  const verb = kind === 'receive' ? 'Sends the following message:' : 'Accepts the following message:';

  return (
    <details className="a-op" open data-anchor={JSON.stringify(['channels', card.channelKey])}>
      <summary className="a-head">
        <span className={`a-badge ${badge}`}>{label}</span>
        <code className="a-address">{address}</code>
        <span className="chev" />
      </summary>
      <div className="a-body">
        {desc && <p className="a-desc">{desc}</p>}
        <div className="a-row">
          <span>Operation ID</span>
          <span className="pill solid-orange">{opId}</span>
        </div>
        {serverNames.length > 0 && (
          <div className="a-servers">
            <div className="muted small">Available only on servers:</div>
            {serverNames.map((n) => (
              <span key={n} className="srv-link">
                {n}
              </span>
            ))}
          </div>
        )}
        {extensions.length > 0 && (
          <details className="ext-box">
            <summary>
              <span>Channel Extensions</span>
              <span className="chev" />
            </summary>
            <div className="bind-body">
              <ExtensionView value={Object.fromEntries(extensions)} />
            </div>
          </details>
        )}
        {messages.length > 0 && <div className="a-accepts">{verb}</div>}
        {messages.length === 0 && <p className="muted small">Este canal no declara mensajes.</p>}
        {messages.map((m) => (
          <MessageBox key={m.id} m={m} spec={spec} />
        ))}
      </div>
    </details>
  );
}

function MessageBox({ m, spec }: { m: AsyncMessage; spec: Obj }) {
  const examples: { label: string; value: unknown }[] = [{ label: 'Payload', value: payloadExample(m.payload, spec) }];
  if (m.headers !== undefined) examples.push({ label: 'Headers', value: payloadExample(m.headers, spec) });
  return (
    <div className="msg-box">
      <div className="msg-title">{m.title ?? m.name}</div>
      {m.contentType && <span className="pill outline-orange">{m.contentType.toUpperCase()}</span>}
      <div className="a-row">
        <span>Message ID</span>
        <span className="pill solid-orange">{m.id}</span>
      </div>
      <Part label="Payload" value={m.payload} spec={spec} defaultOpen />
      {m.headers !== undefined && <Part label="Headers" value={m.headers} spec={spec} />}
      <ExamplesPanel parts={examples} />
    </div>
  );
}

/** Sección plegable (Payload / Headers) con su tipo a la derecha. */
function Part({ label, value, spec, defaultOpen = false }: { label: string; value: unknown; spec: Obj; defaultOpen?: boolean }) {
  return (
    <details className="part" open={defaultOpen}>
      <summary>
        <span className="part-label">{label}</span>
        <span className="part-type">{payloadTypeLabel(value)}</span>
        <span className="chev" />
      </summary>
      <div className="part-body async-view">
        <PayloadView payload={value} spec={spec} />
      </div>
    </details>
  );
}

function ExamplesPanel({ parts }: { parts: { label: string; value: unknown }[] }) {
  const [idx, setIdx] = useState(0);
  if (parts.length === 0) return null;
  const cur = parts[idx] ?? parts[0];
  return (
    <div className="examples-panel">
      <div className="ex-title">Examples</div>
      <div className="ex-buttons">
        {parts.map((p, i) => (
          <button key={p.label} type="button" className={i === idx ? 'ex-btn on' : 'ex-btn'} onClick={() => setIdx(i)}>
            {p.label}
          </button>
        ))}
      </div>
      <JsonView value={cur.value} />
    </div>
  );
}

/** Mensajes de un canal: mapa en 3.x, o el campo "message" de publish/subscribe en 2.x. */
function readMessages(ch: Obj, op: Obj | undefined, spec: Obj): AsyncMessage[] {
  const toMsg = (id: string, raw: unknown): AsyncMessage | undefined => {
    const m = resolveNode(raw, spec);
    if (!m) return undefined;
    return {
      id,
      name: m.name !== undefined ? String(m.name) : id,
      title: m.title !== undefined ? String(m.title) : undefined,
      description: m.description !== undefined ? String(m.description) : undefined,
      contentType: m.contentType !== undefined ? String(m.contentType) : undefined,
      payload: m.payload,
      headers: m.headers,
    };
  };
  if (isObj(ch.messages)) {
    return Object.entries(ch.messages)
      .map(([id, raw]) => toMsg(id, raw))
      .filter((x): x is AsyncMessage => x !== undefined);
  }
  const msg = op?.message;
  if (!isObj(msg)) return [];
  const list: unknown[] = Array.isArray(msg.oneOf) ? msg.oneOf : [msg];
  return list
    .map((raw, i) => toMsg(list.length > 1 ? `mensaje ${i + 1}` : 'message', raw))
    .filter((x): x is AsyncMessage => x !== undefined);
}

const JSON_TYPES = ['object', 'array', 'string', 'number', 'integer', 'boolean', 'null'];

function isSchemaLike(p: Obj): boolean {
  return typeof p.$ref === 'string' || isObj(p.properties) || Array.isArray(p.allOf) || (typeof p.type === 'string' && JSON_TYPES.includes(p.type));
}

function payloadTypeLabel(v: unknown): string {
  if (v === undefined) return '';
  if (typeof v === 'string') return 'String';
  if (isObj(v) && typeof v.type === 'string' && JSON_TYPES.includes(v.type)) return v.type.charAt(0).toUpperCase() + v.type.slice(1);
  return 'Object';
}

/** Valor de ejemplo: schema JSON → ejemplo generado; texto JSON → parseado; otro formato → tal cual. */
function payloadExample(v: unknown, spec: Obj): unknown {
  if (typeof v === 'string') {
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }
  if (isObj(v) && isSchemaLike(v)) return exampleValue(v, spec);
  return v;
}

/** Payload: schema JSON (se muestra como campos), texto JSON, o cualquier otro formato (Avro…) como JSON. */
function PayloadView({ payload, spec }: { payload: unknown; spec: Obj }) {
  if (payload === undefined) return <span className="muted">—</span>;
  if (typeof payload === 'string') {
    try {
      return <JsonView value={JSON.parse(payload)} />;
    } catch {
      return <pre className="json-block">{payload}</pre>;
    }
  }
  if (!isObj(payload)) return <span className="muted">—</span>;
  if (isSchemaLike(payload)) {
    const open = isObj(payload.properties) && payload.additionalProperties !== false;
    return (
      <>
        <div className="schema-tree">
          <SchemaBody schema={payload} spec={spec} depth={0} />
        </div>
        {open && <p className="muted small">Additional properties are allowed.</p>}
      </>
    );
  }
  return <JsonView value={payload} />;
}

function collectGroups(spec: Obj): TagGroup[] {
  const groups = new Map<string, TagGroup>();
  if (Array.isArray(spec.tags)) {
    for (const t of spec.tags.filter(isObj)) {
      groups.set(String(t.name), { name: String(t.name), description: t.description ? String(t.description) : undefined, ops: [] });
    }
  }
  const paths: Obj = isObj(spec.paths) ? spec.paths : {};
  for (const [path, item] of Object.entries(paths)) {
    if (!isObj(item)) continue;
    for (const method of HTTP_METHODS) {
      const op = item[method];
      if (!isObj(op)) continue;
      const tag = Array.isArray(op.tags) && op.tags.length ? String(op.tags[0]) : 'default';
      if (!groups.has(tag)) groups.set(tag, { name: tag, ops: [] });
      groups.get(tag)?.ops.push({ method, path, op, pathParams: Array.isArray(item.parameters) ? item.parameters : [] });
    }
  }
  return [...groups.values()].filter((g) => g.ops.length > 0);
}
