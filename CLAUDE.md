# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Qué es este proyecto

Editor web de YAML para contratos **Swagger 2.0, OpenAPI 3.x y AsyncAPI 2.x/3.x** (YAML/JSON), con la misma disposición que un editor OpenAPI público (editor a la izquierda, documentación renderizada a la derecha). Motivo: la empresa detectó que el editor público guarda en caché los contratos y hubo intentos de hackeo. **La restricción principal es que no se persista ni se transmita nada.** Cualquier cambio debe preservarla.

## Restricciones inamovibles (privacidad)

- **Sin almacenamiento**: no usar `localStorage`, `sessionStorage`, `indexedDB`, cookies, Cache API ni service workers.
- **Sin red**: no usar `fetch`, `XMLHttpRequest`, `sendBeacon`, WebSockets ni cargar scripts, fuentes o estilos externos. `connect-src 'none'` en `public/_headers`.
- **Sin caché**: `public/_headers` fija `Cache-Control: no-store` en todo el sitio. No lo relajes.
- **Sin analítica ni terceros**: ninguna librería que haga telemetría o consulte CDNs. CodeMirror debe seguir empaquetado localmente.
- Importar sólo por acción explícita del usuario: botón de `<input type=file>` o arrastrar y soltar sobre la página (`app/page.tsx`, sólo `.yaml`/`.yml`/`.json`, máximo 5 MB). Exportar por descarga `Blob`.

Antes de añadir una dependencia, verifica que no haga red ni almacenamiento.

## Comandos

```bash
npm install            # instalar dependencias
npm run dev            # servidor de desarrollo (http://localhost:3000)
npm run typecheck      # tsc --noEmit
npm test               # pruebas de lib/contract.ts (node:test + tsx)
npm run build          # genera ./out (export estático)
```

Una sola prueba o archivo:
```bash
node --import tsx --test tests/contract.test.ts
node --import tsx --test --test-name-pattern="operationId duplicado" tests/contract.test.ts
```

No hay linter configurado. Verificación mínima antes de dar algo por terminado: `typecheck` + `test` + `build` + la auditoría de privacidad (grep de `localStorage|fetch\(|...` en `app`, `components`, `lib` y en `out/`).

## Despliegue (Cloudflare Pages)

- Build command: `npm run build`; output directory: `out`.
- O manualmente: `npm run build && npx wrangler pages deploy out --project-name <proyecto>`.
- `public/_headers` y `public/_redirects` se copian a `out/`. Verifica que sigan ahí tras el build.
- `output: 'export'`: no uses API routes, server actions, `headers()`/`rewrites()` ni `next/image` optimizado.

## Arquitectura

Next.js 16 (App Router) + React 19, todo en cliente, una sola ruta (`app/page.tsx`).

- `lib/contract.ts` — núcleo puro, sin React. `analyzeContract(text)`:
  1. Parsea con `yaml` (`parseDocument` + `LineCounter`) para ubicar errores por línea/columna.
  2. Detecta la familia con `detectFamily`: `swagger: "2.0"` → `swagger2`; `openapi: 3.x` → `openapi3`; `asyncapi: 2.x|3.x` → `asyncapi`. Cualquier otra cosa es error. AsyncAPI usa `checkAsyncApi` (servidores como mapa, canales, `operations` de 3.x, mensajes) y no pasa por las reglas de `paths`.
  3. Valida reglas por familia: `info`, `paths`, `responses` con `description`, `operationId` único, parámetros (`in` válido según `PARAM_IN`; `{x}` de ruta declarado y `required: true`; en 2.0 `type` obligatorio y un solo `body` con `schema`), `requestBody.content` en 3.x, y `checkRefs` (cualquier `$ref` local debe resolver).
  4. Devuelve `diagnostics`, `endpoints`, `family`, `specVersion` y `spec` (objeto parseado para renderizar).
  Toda la validación vive aquí; no la dupliques en componentes. `resolveNode` / `resolvePointer` resuelven `$ref` y se reutilizan en la UI.
- `components/ApiDocs.tsx` — documentación renderizada. Para AsyncAPI (diseño según `recursos /`): `AsyncServers` (tarjetas con URL, seguridad y bindings), `AsyncChannels` → `AsyncOp` (una tarjeta por operación SEND/RECEIVE o PUBLISH/SUBSCRIBE, con Operation ID y servidores), `MessageBox` (Payload/Headers plegables y panel Examples), `PayloadView` (schema JSON como campos; otros formatos, como Avro, como JSON) y la sección Mensajes. Los estilos van con el prefijo `.a-`, `.msg-`, `.srv-` y `.async-view` (selector de URL del servidor con botón "Copiar URL"): info, servidores (`servers` en 3.x; `host`+`basePath`+`schemes` en 2.0), operaciones agrupadas por el primer `tag`, parámetros, cuerpo, respuestas y esquemas (`definitions` en 2.0, `components.schemas` en 3.x). Usa `<details>` nativo, sin JS. `flatten` une `allOf`. Los límites (`maxLength`, `minimum`, `maxItems`…) se muestran como pastillas naranjas con `constraintBadges`. Un campo se marca como **cifrado** (`isEncrypted`) si tiene `x-encrypted: true`, `x-cifrado: true`, `format: encrypted` o una descripción con "descifr", "cifrad" o "encript"; se muestra la etiqueta "Cifrado" y la descripción en morado monoespaciado.
- `components/ContractEditor.tsx` — CodeMirror con `@codemirror/lang-yaml`. Expone la vista con `onReady` para saltar a la línea de un error. Se carga con `next/dynamic` y `ssr: false` desde `page.tsx`.
- `app/page.tsx` — barra superior (menús Archivo y Ejemplos con `<details>`), indicador de formato, panel de editor con lista de diagnósticos clicable, y panel de documentación. El análisis se recalcula con `useDeferredValue`; nada se persiste.
- `lib/examples.ts` — ejemplos OpenAPI 3.0.3 (`DEFAULT_EXAMPLE`, precargado en la UI) y Swagger 2.0 (sólo lo usan las pruebas; la UI ya no tiene menú de ejemplos). Si cambias uno, revisa que siga sin errores.
- `tests/contract.test.ts` — pruebas del analizador para ambas familias. Toda regla nueva necesita prueba aquí.

Flujo de datos: `text` (estado React) → `analyzeContract` → `diagnostics` / `spec` → UI.

El divisor entre editor y documentación (`.splitter` en `app/page.tsx`) cambia la proporción `split` (20–80 %) con arrastre, teclado (flechas, Inicio/Fin) o doble clic para restablecer. Vive sólo en memoria: no se guarda en el navegador. En móvil se oculta.

## Convenciones

- Interfaz y textos en español.
- Estilos en `app/globals.css` con variables CSS. El editor es oscuro (fondo negro, sintaxis pastel en `components/ContractEditor.tsx`); la documentación es clara con bloques de operación pastel. No hay Tailwind ni librería de UI.
- `recursos /` contiene capturas de referencia de la empresa con endpoints internos (diseño de secciones, parámetros, respuestas, ejemplos JSON). Es sólo material de diseño: no lo copies a `public/` ni al build.
- "Try it out" y "Authorize" de la documentación están **deshabilitados a propósito**: en un visor OpenAPI envían peticiones reales. No los habilites sin revisar con el equipo de seguridad.
- Los ejemplos de respuesta se generan en `lib/exampleValue.ts` a partir del schema, sin azar ni red.
- El diseño imita la disposición de un editor OpenAPI, pero sin logotipos ni marca de terceros.
- `tsconfig.json` lo reescribe Next en cada build; no lo pelees.

## Agentes del proyecto

Definidos en `.claude/agents/`. Flujo recomendado para tareas no triviales:

1. **contract-scout** (Haiku): localiza archivos y rutas relevantes; no edita.
2. **contract-builder** (Opus): implementa el cambio respetando las restricciones de privacidad.
3. **contract-reviewer** (Opus): revisa el cambio contra las restricciones y corre `typecheck`, `test` y `build`.

## Metadatos para compartir y seguridad del sitio

- **Metadatos** (`app/layout.tsx`): título, descripción, Open Graph, Twitter Card y `theme-color`. Las imágenes absolutas de la vista previa requieren la URL pública al compilar: `SITE_URL=https://<proyecto>.pages.dev npm run build` (en Cloudflare Pages, define la variable `SITE_URL` en el entorno de build). Sin `SITE_URL` no se generan `og:image` ni `og:url`.
- **Imagen de vista previa**: `public/og-image.png` (1200×630). Si cambias el nombre del producto, regénerala.
- **Indexación**: `public/robots.txt` y `X-Robots-Tag` bloquean buscadores; las vistas previas al compartir siguen funcionando.
- **Cabeceras** (`public/_headers`): sin caché, CSP sin conexiones (`connect-src 'none'`), HSTS, `X-Frame-Options: DENY`, COOP/CORP `same-origin`, `Referrer-Policy: no-referrer`.
- **Límites de entrada**: 2 MB de texto y 100 alias YAML (`MAX_TEXT_BYTES`, `MAX_YAML_ALIASES` en `lib/contract.ts`).
- **Prototipos**: nunca copies claves de contratos con asignación directa; usa `setOwn` y `getOwn` de `lib/contract.ts`. Las pruebas de `tests/contract.test.ts` cubren `__proto__`, `constructor` y bombas de alias.
- **Sin estado del navegador**: no usar cookies, `localStorage`, `sessionStorage`, `indexedDB`, Cache API ni service workers. Verificado en Chrome: 0 cookies, 0 almacenamiento, 0 service workers y sólo peticiones al mismo origen.
- **Dependencias**: `npm audit --omit=dev` debe reportar 0 vulnerabilidades.
