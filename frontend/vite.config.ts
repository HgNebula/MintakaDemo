import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// En desarrollo, /api se reenvía al backend (Spring Boot en :8080 o la API PHP: VITE_BACKEND_URL=http://localhost:8081).
// Se quita el header Origin para que funcione con cualquier puerto de Vite sin tocar la configuración CORS.
// VITE_BASE fija la subcarpeta donde vivirá el sitio al compilar (p. ej. /mintakarq/); por defecto, la raíz.
export default defineConfig({
  base: process.env.VITE_BASE ?? '/',
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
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
})
