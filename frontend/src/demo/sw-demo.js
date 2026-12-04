// Service worker de la DEMO EN VIVO.
//
// Un service worker es un «proxy» que el navegador pone entre la página y la red. Aquí atrapa todo lo que va a …/api/
// (las llamadas fetch de la app y también las <img> de fotos y portadas) y, en vez de salir a Internet, se lo pasa a la
// pestaña, que lo reenvía al Web Worker donde corre la API PHP real (PHP compilado a WebAssembly). La respuesta vuelve por
// el mismo camino. Para la app es como si hubiera un servidor.
//
//   app ──fetch──▶ service worker ──postMessage──▶ pestaña ──▶ worker (PHP 8.3 + SQLite) ──▶ respuesta
//
// Se escribe en JavaScript simple porque el navegador lo carga tal cual (no pasa por el empaquetador).

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('message', (e) => {
  if (e.data === 'reclamar') e.waitUntil(self.clients.claim()) // tras una recarga forzada (Ctrl+F5) la pestaña nace sin controlar
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  const alcance = new URL(self.registration.scope)
  if (url.origin !== alcance.origin || !url.pathname.startsWith(alcance.pathname + 'api/')) return
  e.respondWith(atender(e, url, alcance))
})

async function atender(e, url, alcance) {
  const cliente = (e.clientId && (await self.clients.get(e.clientId))) || (await self.clients.matchAll({ type: 'window' }))[0]
  if (!cliente) return new Response('La demo necesita la pestaña abierta', { status: 503 })

  const metodo = e.request.method
  const cuerpo = metodo === 'GET' || metodo === 'HEAD' ? undefined : new Uint8Array(await e.request.arrayBuffer())
  const cabeceras = {}
  e.request.headers.forEach((v, k) => (cabeceras[k] = v))

  const canal = new MessageChannel()
  const respuesta = new Promise((ok) => (canal.port1.onmessage = (m) => ok(m.data)))
  const peticion = { url: url.pathname.slice(alcance.pathname.length - 1) + url.search, method: metodo, headers: cabeceras, body: cuerpo }
  cliente.postMessage({ tipo: 'demo-php', peticion }, [canal.port2, ...(cuerpo ? [cuerpo.buffer] : [])])

  const r = await respuesta
  const sinCuerpo = r.status === 204 || r.status === 304 || metodo === 'HEAD'
  return new Response(sinCuerpo ? null : r.body, { status: r.status, headers: r.headers })
}
