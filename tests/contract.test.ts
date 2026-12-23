import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeContract, anchorFallbacks, anchorForLine, collectAnchors, resolvePointer } from '../lib/contract';
import { OPENAPI_3_EXAMPLE, SWAGGER_2_EXAMPLE } from '../lib/examples';

const errors = (text: string) => analyzeContract(text).diagnostics.filter((d) => d.severity === 'error');
const messages = (text: string) => analyzeContract(text).diagnostics.map((d) => d.message);

test('el ejemplo OpenAPI 3.0.3 es válido y lista sus operaciones', () => {
  const r = analyzeContract(OPENAPI_3_EXAMPLE);
  assert.equal(r.family, 'openapi3');
  assert.equal(r.specVersion, '3.0.3');
  assert.equal(errors(OPENAPI_3_EXAMPLE).length, 0, JSON.stringify(r.diagnostics));
  assert.equal(r.endpoints.length, 4);
});

test('el ejemplo Swagger 2.0 es válido y lista sus operaciones', () => {
  const r = analyzeContract(SWAGGER_2_EXAMPLE);
  assert.equal(r.family, 'swagger2');
  assert.equal(r.specVersion, '2.0');
  assert.equal(errors(SWAGGER_2_EXAMPLE).length, 0, JSON.stringify(r.diagnostics));
  assert.equal(r.endpoints.length, 4);
});

test('acepta OpenAPI 3.1 sin paths como advertencia, no como error', () => {
  const r = analyzeContract('openapi: "3.1.0"\ninfo: {title: T, version: "1"}\n');
  assert.equal(r.family, 'openapi3');
  assert.equal(r.diagnostics.filter((d) => d.severity === 'error').length, 0);
});

test('Swagger 2.0 sin paths es error', () => {
  assert.ok(messages('swagger: "2.0"\ninfo: {title: T, version: "1"}\n').some((m) => m.includes('"paths"')));
});

test('versión no soportada de Swagger y de OpenAPI', () => {
  assert.equal(analyzeContract('swagger: "1.2"\n').family, null);
  assert.ok(messages('openapi: "2.0"\n').some((m) => m.includes('Versión de OpenAPI no soportada')));
});

test('sin swagger ni openapi indica el problema', () => {
  assert.ok(messages('info: {title: T, version: "1"}\n').some((m) => m.includes('swagger: 2.0') || m.includes('openapi')));
});

test('detecta YAML inválido con línea', () => {
  const r = analyzeContract('openapi: 3.0.3\ninfo: [sin cerrar\n');
  assert.ok(r.diagnostics.some((d) => d.severity === 'error' && d.line >= 2));
  assert.equal(r.spec, null);
});

test('detecta operationId duplicado', () => {
  const yml = `openapi: "3.0.3"
info: {title: T, version: "1"}
paths:
  /a:
    get:
      operationId: x
      responses: {"200": {description: ok}}
  /b:
    get:
      operationId: x
      responses: {"200": {description: ok}}
`;
  assert.ok(messages(yml).some((m) => m.includes('operationId duplicado')));
});

test('detecta $ref inexistente', () => {
  const yml = `openapi: "3.0.3"
info: {title: T, version: "1"}
paths:
  /a:
    get:
      operationId: a
      responses:
        "200":
          description: ok
          content:
            application/json:
              schema:
                $ref: "#/components/schemas/NoExiste"
`;
  assert.ok(messages(yml).some((m) => m.includes('Referencia no encontrada: #/components/schemas/NoExiste')));
});

test('exige que los {parámetros} de ruta estén declarados', () => {
  const yml = `swagger: "2.0"
info: {title: T, version: "1"}
paths:
  /pets/{petId}:
    get:
      operationId: getPet
      responses:
        "200": {description: ok}
`;
  assert.ok(messages(yml).some((m) => m.includes('{petId}')));
});

test('Swagger 2.0: parámetro no body necesita type y body necesita schema', () => {
  const yml = `swagger: "2.0"
info: {title: T, version: "1"}
paths:
  /a:
    post:
      operationId: a
      parameters:
        - name: q
          in: query
        - name: b
          in: body
      responses:
        "200": {description: ok}
`;
  const m = messages(yml);
  assert.ok(m.some((x) => x.includes('necesita "type"')));
  assert.ok(m.some((x) => x.includes('necesita "schema"')));
});

test('Swagger 2.0: no admite más de un parámetro body', () => {
  const yml = `swagger: "2.0"
info: {title: T, version: "1"}
paths:
  /a:
    post:
      operationId: a
      parameters:
        - {name: b1, in: body, schema: {type: string}}
        - {name: b2, in: body, schema: {type: string}}
      responses:
        "200": {description: ok}
`;
  assert.ok(messages(yml).some((m) => m.includes('más de un parámetro body')));
});

test('OpenAPI 3: "in" de Swagger 2 (body) no es válido', () => {
  const yml = `openapi: "3.0.3"
info: {title: T, version: "1"}
paths:
  /a:
    post:
      operationId: a
      parameters:
        - {name: b, in: body, schema: {type: string}}
      responses:
        "200": {description: ok}
`;
  assert.ok(messages(yml).some((m) => m.includes('"in" no válido')));
});

test('respuesta sin description es error', () => {
  const yml = `openapi: "3.0.3"
info: {title: T, version: "1"}
paths:
  /a:
    get:
      operationId: a
      responses:
        "200": {}
`;
  assert.ok(messages(yml).some((m) => m.includes('no tiene "description"')));
});

test('resolvePointer escapa ~1 y ~0', () => {
  const root = { a: { 'b/c': { 'd~e': 42 } } };
  assert.equal(resolvePointer(root, '#/a/b~1c/d~0e'), 42);
  assert.equal(resolvePointer(root, '#/a/x'), undefined);
});

// ---------- AsyncAPI ----------
import { ASYNCAPI_3_EXAMPLE } from '../lib/examples';

test('el ejemplo AsyncAPI 3.0 es válido y reconoce la familia', () => {
  const r = analyzeContract(ASYNCAPI_3_EXAMPLE);
  assert.equal(r.family, 'asyncapi');
  assert.equal(r.specVersion, '3.0.0');
  assert.equal(errors(ASYNCAPI_3_EXAMPLE).length, 0, JSON.stringify(r.diagnostics));
});

test('AsyncAPI sin componentes reporta las referencias rotas (caso de contrato truncado)', () => {
  const truncated = `asyncapi: 3.0.0
info:
  title: T
  version: V1.0.0
servers:
  ENTORNO:
    host: localhost:9092
    protocol: kafka
    security:
    - $ref: '#/components/securitySchemes/plaintext'
channels:
  TP-GESTION:
    address: TP-GESTION
    messages:
      publish.message:
        $ref: '#/components/messages/gestion-usuarios-add-schema'
    servers:
    - $ref: '#/servers/ENTORNO'
`;
  const m = messages(truncated);
  assert.equal(analyzeContract(truncated).family, 'asyncapi');
  assert.ok(m.some((x) => x.includes('#/components/securitySchemes/plaintext')));
  assert.ok(m.some((x) => x.includes('#/components/messages/gestion-usuarios-add-schema')));
});

test('AsyncAPI: versión no soportada, action inválido y servidor sin host', () => {
  assert.equal(analyzeContract('asyncapi: "1.0.0"\n').family, null);
  const yml = `asyncapi: 3.0.0
info: {title: T, version: "1"}
servers:
  s1:
    protocol: kafka
operations:
  op1:
    action: publish
    channel: {}
`;
  const m = messages(yml);
  assert.ok(m.some((x) => x.includes('necesita "host"')));
  assert.ok(m.some((x) => x.includes('action "send" o "receive"')));
});

test('AsyncAPI 2.x con publish/subscribe se reconoce', () => {
  const yml = `asyncapi: "2.6.0"
info: {title: T, version: "1"}
channels:
  eventos:
    publish:
      message:
        payload: {type: string}
`;
  const r = analyzeContract(yml);
  assert.equal(r.family, 'asyncapi');
  assert.equal(r.specVersion, '2.6.0');
  assert.equal(r.diagnostics.filter((d) => d.severity === 'error').length, 0);
});

// ---------- Seguridad ----------
test('una clave __proto__ en el contrato no contamina Object.prototype', () => {
  const yml = `openapi: "3.0.3"
info: {title: T, version: "1"}
paths: {}
components:
  schemas:
    Malo:
      type: object
      allOf:
        - {properties: {__proto__: {type: string}}}
        - {properties: {constructor: {type: string}}}
`;
  analyzeContract(yml);
  assert.equal(({} as Record<string, unknown>).type, undefined);
  assert.equal(({} as Record<string, unknown>).polluted, undefined);
});

test('$ref a claves heredadas (constructor, __proto__) no se resuelve', () => {
  const root = { a: 1 };
  assert.equal(resolvePointer(root, '#/constructor'), undefined);
  assert.equal(resolvePointer(root, '#/__proto__'), undefined);
});

test('rechaza YAML con demasiados alias (bomba de expansión)', () => {
  const lines = ['a0: &a0 [x, x, x, x, x, x, x, x, x, x]'];
  for (let i = 1; i <= 12; i++) lines.push(`a${i}: &a${i} [${Array(10).fill(`*a${i - 1}`).join(', ')}]`);
  const started = Date.now();
  const r = analyzeContract(lines.join('\n'));
  assert.ok(Date.now() - started < 2000);
  assert.ok(r.diagnostics.some((d) => d.severity === 'error'));
});

test('rechaza documentos de más de 2 MB sin analizarlos', () => {
  const big = 'openapi: "3.0.3"\n' + 'x: "' + 'a'.repeat(2_100_000) + '"\n';
  const r = analyzeContract(big);
  assert.equal(r.spec, null);
  assert.ok(r.diagnostics.some((d) => d.message.includes('2 MB')));
});

test('collectAnchors ubica operaciones y schemas por línea', () => {
  const anchors = collectAnchors(OPENAPI_3_EXAMPLE);
  const get = anchors.find((a) => JSON.stringify(a.path) === JSON.stringify(['paths', '/pets', 'get']));
  const schema = anchors.find((a) => JSON.stringify(a.path) === JSON.stringify(['components', 'schemas', 'Pet']));
  assert.ok(get && get.line > 1);
  assert.ok(schema && schema.line > get.line);
  const lines = anchors.map((a) => a.line);
  assert.deepEqual(lines, [...lines].sort((a, b) => a - b));
});

test('anchorForLine devuelve la sección que contiene la línea', () => {
  const anchors = [
    { path: ['a'], line: 2, col: 1 },
    { path: ['b'], line: 10, col: 1 },
  ];
  assert.equal(anchorForLine(anchors, 1), undefined);
  assert.deepEqual(anchorForLine(anchors, 5)?.path, ['a']);
  assert.deepEqual(anchorForLine(anchors, 10)?.path, ['b']);
  assert.deepEqual(anchorForLine(anchors, 99)?.path, ['b']);
});

test('collectAnchors registra cada clave con su línea exacta (parámetros, propiedades)', () => {
  const anchors = collectAnchors(OPENAPI_3_EXAMPLE);
  const param = anchors.find((a) => JSON.stringify(a.path) === JSON.stringify(['paths', '/pets', 'get', 'parameters', 0]));
  const prop = anchors.find((a) => JSON.stringify(a.path) === JSON.stringify(['components', 'schemas', 'NewPet', 'properties', 'name']));
  assert.ok(param && prop);
  const lines = OPENAPI_3_EXAMPLE.split('\n');
  assert.match(lines[prop.line - 1], /^\s*name:\s*$/);
  assert.ok(anchors.length > 50);
});

test('anchorFallbacks prueba la clave y luego sus padres', () => {
  assert.deepEqual(anchorFallbacks('["a","b",0,"c"]'), ['["a","b",0,"c"]', '["a","b",0]', '["a","b"]', '["a"]']);
});
