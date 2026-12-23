import type { Metadata, Viewport } from 'next';
import './globals.css';

// URL pública del sitio (p. ej. https://mi-proyecto.pages.dev). Se toma al compilar:
//   SITE_URL=https://mi-proyecto.pages.dev npm run build
// Sin ella, las vistas previas al compartir no llevan imagen absoluta (Next no adivina el dominio).
const SITE_URL = process.env.SITE_URL?.trim() || undefined;

const TITLE = 'Editor de YAML · OpenAPI, Swagger y AsyncAPI';
const DESCRIPTION =
  'Editor y visor de contratos YAML/JSON para OpenAPI 3.x, Swagger 2.0 y AsyncAPI 2.x/3.x. Valida y documenta tu contrato en el navegador: sin caché, sin cookies y sin almacenamiento.';

export const metadata: Metadata = {
  ...(SITE_URL ? { metadataBase: new URL(SITE_URL) } : {}),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: 'Editor de YAML',
  keywords: ['YAML', 'OpenAPI', 'Swagger', 'AsyncAPI', 'contratos de API', 'validador', 'documentación de API'],
  referrer: 'no-referrer',
  // Sin indexación: es una herramienta interna. Las vistas previas al compartir siguen funcionando.
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: { index: false, follow: false, noimageindex: true },
  },
  openGraph: {
    type: 'website',
    locale: 'es_MX',
    siteName: 'Editor de YAML',
    title: TITLE,
    description: DESCRIPTION,
    ...(SITE_URL ? { url: SITE_URL, images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'Editor de YAML para OpenAPI, Swagger y AsyncAPI' }] } : {}),
  },
  twitter: {
    card: SITE_URL ? 'summary_large_image' : 'summary',
    title: TITLE,
    description: DESCRIPTION,
    ...(SITE_URL ? { images: ['/og-image.png'] } : {}),
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#1b2433' },
    { media: '(prefers-color-scheme: dark)', color: '#1b2433' },
  ],
  colorScheme: 'light',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <head>
        <meta name="referrer" content="no-referrer" />
        <meta name="format-detection" content="telephone=no, date=no, email=no, address=no" />
      </head>
      <body>{children}</body>
    </html>
  );
}
