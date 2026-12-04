import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

// En desarrollo, /api se reenvía al backend (Spring Boot en :8080 o la API PHP: VITE_BACKEND_URL=http://localhost:8081).
// Se quita el header Origin para que funcione con cualquier puerto de Vite sin tocar la configuración CORS.
// VITE_BASE fija la subcarpeta donde vivirá el sitio al compilar (p. ej. /mintakarq/); por defecto, la raíz.
//
// DEMO EN VIVO (npm run build:demo = modo "demo", ver .env.demo y src/demo/): la API PHP corre dentro del navegador con PHP compilado a WebAssembly.
const vacio = fileURLToPath(new URL('./src/demo/vacio.ts', import.meta.url))

/**
 * php-wasm trae las 8 versiones de PHP y dos variantes de cada una (jspi y asyncify): sin esto el build copiaría cientos
 * de MB. Se deja solo PHP 8.3 asyncify (~18 MB, ~7 MB comprimido) y se sirve el service worker de la demo.
 */
function demoPhp(): Plugin {
  const sw = fileURLToPath(new URL('./src/demo/sw-demo.js', import.meta.url))
  return {
    name: 'demo-php',
    enforce: 'pre',
    resolveId(fuente, importador) {
      if (/^@php-wasm\/web-\d+-\d+$/.test(fuente) && fuente !== '@php-wasm/web-8-3') return vacio
      // El cargador de 8.3 elige jspi o asyncify al vuelo: se deja solo asyncify para no publicar dos .wasm de 18 MB
      if (fuente === './jspi/php_8_3.js' && importador?.includes('web-8-3')) return this.resolve('./asyncify/php_8_3.js', importador)
      if (fuente === 'wasm-feature-detect') return vacio
      if (/icu\.dat$/.test(fuente) || /intl\.so\?url$/.test(fuente)) return vacio
      return null
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.split('?')[0].endsWith('/sw-demo.js')) return next()
        res.setHeader('Content-Type', 'text/javascript')
        res.end(readFileSync(sw))
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'sw-demo.js', source: readFileSync(sw, 'utf8') })
    },
  }
}

export default defineConfig(({ mode }) => {
  const DEMO = mode === 'demo'
  return {
    base: process.env.VITE_BASE ?? (DEMO ? '/demos/mintakarq/' : '/'),
    build: DEMO ? { outDir: 'dist-demo' } : undefined,
    plugins: [react(), tailwindcss(), ...(DEMO ? [demoPhp()] : [])],
    worker: { format: 'es' as const, plugins: () => (DEMO ? [demoPhp()] : []) },
    optimizeDeps: { exclude: ['@php-wasm/web', '@php-wasm/web-8-3'] },
    server: {
      port: 5173,
      fs: { allow: ['..'] }, // la demo importa los .php de ../php/api
      proxy: {
        '/api': {
          target: process.env.VITE_BACKEND_URL ?? 'http://localhost:8080',
          changeOrigin: true,
          configure: (proxy) => {
            proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'))
          },
        },
      },
    },
  }
})
