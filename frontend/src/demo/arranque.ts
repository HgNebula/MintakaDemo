/**
 * Arranque de la DEMO EN VIVO (solo existe en el build con VITE_DEMO=1; main.tsx lo importa de forma dinámica).
 *
 * 1. Muestra una pantalla de carga: PHP en WebAssembly pesa ~7 MB comprimido y tarda unos segundos la primera vez.
 * 2. Arranca el Web Worker con la API PHP (php-worker.ts).
 * 3. Registra el service worker (sw-demo.js), que atrapa las peticiones a …/api/ y las manda aquí; esta pestaña se las
 *    pasa al worker con un MessagePort, para que la respuesta vuelva directo al service worker.
 * 4. Pinta la etiqueta «DEMO» con los usuarios de prueba y el botón para empezar de cero.
 */
import { BASE } from '../ui/rutas'
import { guardarToken } from '../api/cliente'

const ESTILO = `
.demo-carga{position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:#0f1115;color:#e8e8ea;font:15px/1.5 Inter,system-ui,sans-serif}
.demo-carga .caja{max-width:420px;padding:28px;text-align:center}
.demo-carga h1{margin:0 0 6px;font:800 22px Manrope,system-ui,sans-serif}
.demo-carga .barra{height:4px;margin:18px 0 10px;border-radius:4px;background:#262a33;overflow:hidden}
.demo-carga .barra i{display:block;width:40%;height:100%;border-radius:4px;background:#7c5cff;animation:demo-ir 1.2s ease-in-out infinite}
.demo-carga small{color:#9a9da3}
@keyframes demo-ir{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
@media (prefers-reduced-motion:reduce){.demo-carga .barra i{animation:none;width:100%}}
.demo-etiqueta{position:fixed;right:12px;bottom:12px;z-index:9998;display:grid;justify-items:end;gap:8px;font:13px/1.45 Inter,system-ui,sans-serif}
.demo-etiqueta>button{border:0;border-radius:999px;padding:5px 14px;font-weight:700;letter-spacing:.08em;color:#fff;cursor:pointer;background:linear-gradient(135deg,#7c5cff,#e0569a);box-shadow:0 4px 14px rgba(60,30,120,.35)}
.demo-etiqueta .panel{width:min(340px,calc(100vw - 24px));padding:14px 16px;border-radius:14px;color:#1d1f24;background:#fff;box-shadow:0 12px 32px rgba(0,0,0,.28)}
.demo-etiqueta .panel p{margin:0 0 8px}
.demo-etiqueta .panel .acciones{display:flex;gap:12px;align-items:center;margin-top:10px}
.demo-etiqueta .panel .acciones button{border:0;border-radius:9px;padding:6px 12px;font:inherit;font-weight:600;color:#fff;background:#7c5cff;cursor:pointer}
.demo-etiqueta .panel a{color:#6a4dff}
`

function pantallaDeCarga() {
  const estilo = document.createElement('style')
  estilo.textContent = ESTILO
  document.head.append(estilo)
  const div = document.createElement('div')
  div.className = 'demo-carga'
  div.setAttribute('role', 'status')
  div.innerHTML = `<div class="caja"><h1>MintakaRQ · demo en vivo</h1>
    <p>La API PHP real va a correr dentro de tu navegador, compilada a WebAssembly, con una base SQLite.</p>
    <div class="barra"><i></i></div><small class="paso">Preparando…</small></div>`
  document.body.append(div)
  return {
    paso: (t: string) => (div.querySelector('.paso')!.textContent = t),
    error: (t: string) => {
      div.querySelector('.barra')!.remove()
      div.querySelector('.paso')!.textContent = 'No se pudo iniciar la demo: ' + t
    },
    quitar: () => div.remove(),
  }
}

function etiqueta(worker: Worker) {
  const caja = document.createElement('aside')
  caja.className = 'demo-etiqueta'
  caja.setAttribute('aria-label', 'Demo')
  caja.innerHTML = `<button type="button" aria-expanded="false">DEMO</button>`
  const boton = caja.querySelector('button')!
  boton.addEventListener('click', () => {
    const abierta = boton.getAttribute('aria-expanded') === 'true'
    boton.setAttribute('aria-expanded', String(!abierta))
    caja.querySelector('.panel')?.remove()
    if (abierta) return
    const panel = document.createElement('div')
    panel.className = 'panel'
    panel.innerHTML = `
      <p><b>Todo corre en tu navegador.</b> La API es el código PHP real del proyecto, ejecutado con PHP 8.3 compilado a
      WebAssembly; la base de datos es SQLite. Tus cambios se guardan solo aquí.</p>
      <p>Entra con cualquiera de los usuarios de la pantalla de inicio: cada rol ve y puede hacer cosas distintas
      (prueba el coordinador para asignar y el desarrollador para mover sus RQs).</p>
      <div class="acciones"><button type="button">Restablecer demo</button>
      <a href="https://github.com/HgNebula/MintakaDemo" target="_blank" rel="noopener">Ver código</a></div>`
    panel.querySelector('button')!.addEventListener('click', () => {
      worker.addEventListener('message', (e) => {
        if (e.data?.tipo !== 'borrado') return
        guardarToken(null)
        localStorage.removeItem('mintakarq:ori') // ORI vuelve a ofrecer el tutorial
        location.href = `${BASE}/`
      })
      worker.postMessage({ tipo: 'borrar' })
    })
    caja.append(panel)
  })
  document.body.append(caja)
}

export async function iniciarDemo() {
  const carga = pantallaDeCarga()
  try {
    if (!('serviceWorker' in navigator)) throw new Error('este navegador no admite service workers')

    const worker = new Worker(new URL('./php-worker.ts', import.meta.url), { type: 'module' })
    const listo = new Promise<void>((ok, mal) => {
      worker.addEventListener('message', (e) => {
        if (e.data?.tipo === 'progreso') carga.paso(e.data.texto)
        if (e.data?.tipo === 'listo') ok()
        if (e.data?.tipo === 'error') mal(new Error(e.data.texto))
      })
      worker.addEventListener('error', (e) => mal(new Error(e.message || 'el worker no arrancó')))
    })

    // Puente: lo que el service worker atrapa se lo pasamos al worker de PHP (con su puerto de respuesta).
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.tipo !== 'demo-php') return
      const p = e.data.peticion
      worker.postMessage(p, [e.ports[0], ...(p.body ? [p.body.buffer] : [])])
    })

    const registro = await navigator.serviceWorker.register(`${BASE}/sw-demo.js`, { scope: `${BASE}/` })
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) {
      const controlada = new Promise((ok) => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }))
      registro.active?.postMessage('reclamar')
      await controlada
    }

    await listo
    carga.quitar()
    etiqueta(worker)
    // ORI, la mascota guía (tutorial + preguntas frecuentes). Va en un archivo aparte que se carga después: no retrasa la app.
    import('./ori-mintaka').then((m) => m.iniciarOri()).catch((e) => console.warn('ORI no disponible', e))
  } catch (e) {
    carga.error(e instanceof Error ? e.message : String(e))
    throw e
  }
}
