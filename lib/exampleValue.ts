import { isObj, resolveNode, setOwn, type Obj } from './contract';

/** Genera un valor de ejemplo a partir de un schema (sin red, sin azar). */
export function exampleValue(schema: unknown, spec: Obj, depth = 0): unknown {
  const s = resolveNode(schema, spec);
  if (!s || depth > 6) return null;
  if (s.example !== undefined) return s.example;
  if (s.default !== undefined) return s.default;
  if (Array.isArray(s.enum) && s.enum.length > 0) return s.enum[0];

  if (Array.isArray(s.allOf)) {
    const merged: Obj = {};
    for (const part of s.allOf) {
      const v = exampleValue(part, spec, depth + 1);
      if (isObj(v)) for (const [k, item] of Object.entries(v)) setOwn(merged, k, item);
    }
    if (isObj(s.properties)) for (const [k, v] of Object.entries(s.properties)) setOwn(merged, k, exampleValue(v, spec, depth + 1));
    return merged;
  }
  for (const alt of [s.oneOf, s.anyOf]) {
    if (Array.isArray(alt) && alt.length > 0) return exampleValue(alt[0], spec, depth + 1);
  }

  const type = typeof s.type === 'string' ? s.type : isObj(s.properties) ? 'object' : undefined;
  if (type === 'object') {
    const out: Obj = {};
    if (isObj(s.properties)) for (const [k, v] of Object.entries(s.properties)) setOwn(out, k, exampleValue(v, spec, depth + 1));
    return out;
  }
  if (type === 'array') return [exampleValue(s.items, spec, depth + 1)];
  if (type === 'integer' || type === 'number') return 0;
  if (type === 'boolean') return false;
  if (type === 'string') return stringExample(s.format);
  return null;
}

function stringExample(format: unknown): string {
  switch (format) {
    case 'date':
      return '2024-01-31';
    case 'date-time':
      return '2024-01-31T12:00:00Z';
    case 'uuid':
      return '3fa85f64-5717-4562-b3fc-2c963f66afa6';
    case 'email':
      return 'usuario@ejemplo.com';
    default:
      return 'string';
  }
}
