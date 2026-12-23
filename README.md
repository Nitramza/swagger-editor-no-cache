# Editor de YAML

Editor web para contratos **OpenAPI 3.x**, **Swagger 2.0** y **AsyncAPI 2.x / 3.x**, en YAML o JSON. Valida el documento mientras escribes y muestra su documentación al lado, con el mismo estilo de un visor de contratos.

Pensado para entornos donde **los contratos no deben guardarse en caché, en cookies ni en almacenamiento del navegador**. Todo ocurre en memoria, dentro de la pestaña.

## Características

- Editor YAML con resaltado, números de línea y tema oscuro.
- Validación en vivo: errores y avisos con línea y columna; al hacer clic se salta a la línea.
- Documentación renderizada:
  - **OpenAPI / Swagger:** servidores, operaciones por etiqueta, parámetros, cuerpos, respuestas, headers, esquemas y ejemplos generados.
  - **AsyncAPI:** servidores con seguridad y bindings, canales y operaciones (SEND/RECEIVE, PUBLISH/SUBSCRIBE), mensajes, payloads y headers.
- Límites marcados en los campos (`maxLength`, `maximum`, `maxItems`…) y campos cifrados destacados.
- Importar por botón o arrastrando el archivo a la página (`.yaml`, `.yml`, `.json`, máximo 5 MB).
- Exportar como YAML o JSON.
- Divisor arrastrable entre editor y documentación.
- Diseño responsivo.

## Privacidad

- Sin caché: las cabeceras de la aplicación son `Cache-Control: no-store`.
- Sin cookies, sin `localStorage`, `sessionStorage`, `indexedDB` ni service workers.
- Sin red: no hace peticiones a servicios externos. "Try it out" y "Authorize" están deshabilitados a propósito.
- Metadatos para compartir sin datos personales, y sin indexación en buscadores.

## Requisitos

- Node.js 20.9 o superior (probado con Node 22).
- npm.

## Desarrollo

```bash
npm install
npm run dev          # http://localhost:3000
```

## Pruebas y calidad

```bash
npm run typecheck    # tsc --noEmit
npm test             # pruebas del analizador (node:test + tsx)
npm audit --omit=dev # dependencias de producción
```

## Compilación y despliegue

La aplicación se compila como **sitio estático** en `out/`.

```bash
npm run build
```

Para que las vistas previas al compartir tengan imagen y URL absolutas, indica la URL pública al compilar:

```bash
SITE_URL=https://tu-proyecto.pages.dev npm run build
```

### Cloudflare Pages

- Build command: `npm run build`
- Build output directory: `out`
- Variable de entorno de build (recomendada): `SITE_URL`
- Las cabeceras de seguridad y de caché están en `public/_headers`.

## Estructura

```
app/          Página principal, layout, estilos e icono
components/   Editor (CodeMirror) y documentación renderizada
lib/          Analizador de contratos, ejemplos y generador de valores de ejemplo
tests/        Pruebas del analizador
public/       Cabeceras de Cloudflare, robots.txt e imagen para compartir
```

## Versionado

Ramas `master` (versiones publicadas) y `develop` (trabajo en curso). Cada versión se etiqueta en `master` como `vX.Y.Z`.

## Licencia

Distribuido bajo la licencia [MIT](LICENSE). Copyright © 2026 Nitramza.
