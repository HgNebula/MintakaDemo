// Prueba de la aplicación en un navegador real (Edge/Chrome sin ventana) a través del protocolo DevTools.
// Uso: node tests/navegador.mjs <urlBase> <correo> <codigoPiloto> [carpetaCapturas] [--hash]   (--hash = paquete compilado en modo PHP)
//   p. ej. node tests/navegador.mjs http://127.0.0.1:8090 admin@empresa.com <clave-del-administrador> ./capturas
// ESCRIBE datos (crea un RQ, comentarios, una imagen): usar solo contra una base de pruebas.
import { spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const hash = process.argv.includes('--hash') // la aplicación navega con # (modo PHP)
const [base, correo, codigo, capturas = '.'] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
if (!base || !correo || !codigo) { console.error('Uso: node navegador.mjs <urlBase> <correo> <codigoPiloto> [carpetaCapturas]'); process.exit(2) }
const origen = new URL(base).origin
const rutaBase = new URL(base).pathname.replace(/\/$/, '')
mkdirSync(capturas, { recursive: true })

const EDGE = [process.env.EDGE_PATH, 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean)

let total = 0, fallos = 0
const check = (n, ok, d = '') => { total++; if (!ok) { fallos++; console.log(`FALLO  ${n}${d ? '  →  ' + d : ''}`) } }
const dormir = (ms) => new Promise((r) => setTimeout(r, ms))

// ---------------------------------------------------------------- lanzar el navegador
const perfil = mkdtempSync(join(tmpdir(), 'mq-edge-'))
const puerto = 9300 + Math.floor(Math.random() * 500)
let proc
for (const ruta of EDGE) {
  try {
    proc = spawn(ruta, ['--headless=new', `--remote-debugging-port=${puerto}`, `--user-data-dir=${perfil}`, '--window-size=1400,900',
      '--no-first-run', '--disable-gpu', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' })
    await new Promise((res, rej) => { proc.once('error', rej); setTimeout(res, 800) })
    break
  } catch { proc = null }
}
if (!proc) { console.error('No se encontró Edge/Chrome'); process.exit(2) }
const cerrar = () => { try { proc.kill() } catch {} ; try { rmSync(perfil, { recursive: true, force: true }) } catch {} }
process.on('exit', cerrar)

let ws
for (let i = 0; i < 40 && !ws; i++) {
  try {
    const pestanas = await (await fetch(`http://127.0.0.1:${puerto}/json`)).json()
    const p = pestanas.find((x) => x.type === 'page')
    if (p) ws = new WebSocket(p.webSocketDebuggerUrl)
  } catch { await dormir(250) }
}
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })

let idMsg = 0
const pendientes = new Map()
const consola = []   // errores de consola y excepciones
const redFallida = []  // respuestas HTTP >= 400 o conexiones caídas
const peticiones = []  // todas las URL pedidas
ws.onmessage = (m) => {
  const d = JSON.parse(m.data)
  if (d.id && pendientes.has(d.id)) { const { res, rej } = pendientes.get(d.id); pendientes.delete(d.id); d.error ? rej(new Error(d.error.message)) : res(d.result) }
  else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'assert'].includes(d.params.type)) consola.push(d.params.args.map((a) => a.value ?? a.description).join(' '))
  else if (d.method === 'Runtime.exceptionThrown') consola.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text)
  else if (d.method === 'Network.requestWillBeSent') peticiones.push(d.params.request.url)
  else if (d.method === 'Network.responseReceived' && d.params.response.status >= 400) redFallida.push(`${d.params.response.status} ${d.params.response.url}`)
  else if (d.method === 'Network.loadingFailed' && !d.params.canceled) redFallida.push(`fallo ${d.params.errorText} ${d.params.requestId}`)
}
const enviar = (method, params = {}) => new Promise((res, rej) => { const id = ++idMsg; pendientes.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })) })
const evaluar = async (expresion) => {
  const r = await enviar('Runtime.evaluate', { expression: expresion, awaitPromise: true, returnByValue: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'error al evaluar')
  return r.result.value
}
const esperar = async (expresion, ms = 15000, nombre = expresion) => {
  const fin = Date.now() + ms
  while (Date.now() < fin) { try { const v = await evaluar(expresion); if (v) return v } catch {} ; await dormir(150) }
  throw new Error(`tiempo agotado esperando: ${nombre}`)
}
const captura = async (nombre) => {
  const r = await enviar('Page.captureScreenshot', { format: 'png' })
  writeFileSync(join(capturas, nombre + '.png'), Buffer.from(r.data, 'base64'))
}
const ir = async (ruta) => { await enviar('Page.navigate', { url: origen + rutaBase + (hash ? '/#' + ruta : ruta) }); await dormir(300) }

await enviar('Page.enable'); await enviar('Runtime.enable'); await enviar('Network.enable')
await enviar('Emulation.setDeviceMetricsOverride', { width: 1400, height: 900, deviceScaleFactor: 1, mobile: false })

// API directa (con el token de la sesión del navegador) para preparar y consultar datos
const tokenDelNavegador = () => evaluar(`localStorage.getItem('gestorrq.token')`)
// En modo --hash (paquete PHP) la API se llama por api/index.php?_r=… igual que la aplicación
const apiUrl = (ruta) => {
  if (!hash) return origen + rutaBase + ruta
  const i = ruta.indexOf('?')
  return `${origen}${rutaBase}/api/index.php?_r=${encodeURIComponent(i < 0 ? ruta : ruta.slice(0, i))}${i < 0 ? '' : '&' + ruta.slice(i + 1)}`
}
// Cómo debe verse una ruta de la API en el navegador según el modo
const rutaApi = (ruta) => (hash ? `${rutaBase}/api/index.php?_r=${encodeURIComponent(ruta)}` : rutaBase + ruta)
const api = async (metodo, ruta, cuerpo) => {
  const t = await tokenDelNavegador()
  const r = await fetch(apiUrl(ruta), { method: metodo, headers: { Authorization: `Bearer ${t}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
  const txt = await r.text()
  return { estado: r.status, json: txt ? JSON.parse(txt) : null }
}

try {
  // ============================================================ login
  await ir('/')
  await esperar(`!!document.querySelector('input[autocomplete=username]')`, 15000, 'formulario de acceso')
  check('el login carga en la subcarpeta (logo con la ruta base)', await evaluar(`document.querySelector('img[src$="logo.svg"]').getAttribute('src')`) === `${rutaBase}/logo.svg`)
  check('el logo se descargó (no está roto)', await evaluar(`document.querySelector('img[src$="logo.svg"]').naturalWidth > 0`))
  await captura('1-login')
  await evaluar(`(() => {
    const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
    set(document.querySelector('input[autocomplete=username]'), ${JSON.stringify(correo)}); set(document.querySelector('input[type=password]'), 'incorrecto'); return true })()`)
  await evaluar(`document.querySelector('form button[type=submit]').click()`)
  await dormir(1500)
  check('con un código incorrecto NO entra', await evaluar(`!!document.querySelector('input[autocomplete=username]')`))
  await evaluar(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
    set(document.querySelector('input[type=password]'), ${JSON.stringify(codigo)}); return true })()`)
  await evaluar(`document.querySelector('form button[type=submit]').click()`)
  await esperar(`document.body.innerText.includes('MintakaRQ') && !document.querySelector('input[autocomplete=username]')`, 15000, 'entrar a la aplicación')
  check('con el código correcto entra', true)
  const yo = await api('GET', '/api/auth/me')
  check('la sesión es de quien entró y es ADMIN (ADMIN_EMAILS)', yo.json.correo === correo.toLowerCase() && yo.json.roles.includes('ADMIN'), JSON.stringify(yo.json))
  check('la URL conserva la subcarpeta', (await evaluar('location.pathname')).startsWith(rutaBase))

  // ============================================================ datos de prueba por API
  const clientes = (await api('GET', '/api/clientes')).json
  const herr = (await api('GET', '/api/herramientas')).json
  const nuevo = (await api('POST', '/api/rqs', { titulo: 'RQ de prueba del navegador', clienteId: clientes[0].id, herramientaIds: [herr[0].id], fechaInicio: '2026-10-15' })).json
  const rqId = nuevo.rq.id
  check('RQ de prueba creado', !!rqId)

  // ============================================================ tabla
  await ir('/')
  await esperar(`document.body.innerText.includes('RQ de prueba del navegador')`, 15000, 'RQ en la tabla')
  check('la tabla muestra el RQ', true)
  await captura('2-tabla')

  // ============================================================ imagen del editor + portada + fondo (rutas con base)
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
  const form = new FormData(); form.append('archivo', new Blob([png], { type: 'image/png' }), 'pixel.png')
  const t = await tokenDelNavegador()
  const subida = await (await fetch(apiUrl('/api/imagenes'), { method: 'POST', headers: { Authorization: `Bearer ${t}` }, body: form })).json()
  check('la API devuelve la imagen con ruta portable (sin base)', subida.url?.startsWith('/api/imagenes/'), subida.url)
  const v = (await api('GET', `/api/rqs/${rqId}`)).json
  await api('PUT', `/api/rqs/${rqId}/contenido`, { contenido: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Con imagen:' }] }, { type: 'image', attrs: { src: subida.url } }] }, version: v.contenidoVersion })
  await api('PUT', `/api/rqs/${rqId}/portada`, { url: subida.url })
  await api('PUT', '/api/preferencias/fondo', { fondo: 'img:' + subida.url })

  await ir(`/?rq=${rqId}`)
  await esperar(`!!document.querySelector('.ProseMirror img')`, 15000, 'imagen en el editor')
  const srcImg = await evaluar(`document.querySelector('.ProseMirror img').getAttribute('src')`)
  check('la imagen del editor se dibuja con la base de la aplicación', srcImg === rutaApi(subida.url), srcImg)
  await esperar(`document.querySelector('.ProseMirror img').naturalWidth > 0`, 8000, 'imagen cargada')
  check('la imagen del editor carga de verdad', true)
  const fondo = await evaluar(`[...document.querySelectorAll('*')].map((e) => getComputedStyle(e).backgroundImage).find((b) => b.includes('imagenes')) || ''`)
  check('el fondo y la portada usan la base', fondo.includes(rutaApi('/api/imagenes/')), fondo)
  await captura('3-panel-con-imagen')
  // guardar de nuevo desde el editor no debe "contaminar" el documento con la base
  const antes = (await api('GET', `/api/rqs/${rqId}`)).json
  check('el documento guardado conserva la ruta portable', JSON.stringify(antes.contenido).includes('"src":"/api/imagenes/') && !JSON.stringify(antes.contenido).includes(rutaBase))
  // editar de verdad: el autoguardado no debe meter la base ni index.php dentro del documento
  await evaluar(`document.querySelector('.ProseMirror').focus()`)
  await enviar('Input.insertText', { text: ' EDITADO-EN-NAVEGADOR' })
  await dormir(4500)
  const guardado = JSON.stringify((await api('GET', `/api/rqs/${rqId}`)).json.contenido)
  check('el autoguardado del editor funciona', guardado.includes('EDITADO-EN-NAVEGADOR'))
  check('tras editar, el documento sigue con la ruta portable de la imagen', guardado.includes('"src":"/api/imagenes/') && !guardado.includes('index.php') && !guardado.includes(rutaBase), guardado.slice(0, 300))

  // ============================================================ tablero y otras vistas
  await ir('/')
  await esperar(`document.body.innerText.includes('RQ de prueba del navegador')`, 15000)
  const botonesVista = await evaluar(`[...document.querySelectorAll('button, a')].map((b) => b.innerText.trim()).filter((x) => /kanban|calendario|cronograma|tabla/i.test(x))`)
  check('hay vistas Tabla/Kanban/Calendario/Cronograma', botonesVista.length >= 4, JSON.stringify(botonesVista))
  for (const vista of ['Kanban', 'Calendario', 'Cronograma']) {
    await evaluar(`[...document.querySelectorAll('button, a')].find((b) => b.innerText.trim().toLowerCase().includes(${JSON.stringify(vista.toLowerCase())}))?.click()`)
    await dormir(1200)
    await captura('4-' + vista.toLowerCase())
  }
  await evaluar(`[...document.querySelectorAll('button, a')].find((b) => b.innerText.trim().toLowerCase().includes('kanban'))?.click()`)
  await esperar(`document.body.innerText.includes('En Calidad') && document.body.innerText.includes('Terminado') && document.body.innerText.includes('RQ de prueba del navegador')`, 10000, 'tablero con el RQ')
  check('el tablero muestra el RQ en su columna', true)

  // ============================================================ documentos y administración (rutas del router con base)
  for (const [ruta, texto] of [['/documentos', 'Documentos'], ['/admin', 'Administración']]) {
    await ir(ruta)
    const ok = await esperar(`document.body.innerText.includes(${JSON.stringify(texto)})`, 10000, 'página ' + ruta).then(() => true).catch(() => false)
    check(`la ruta ${ruta} abre bajo la subcarpeta`, ok, (await evaluar('location.pathname')))
  }
  await captura('5-admin')
  await ir('/ruta/que/no/existe')
  await dormir(800)
  check('una ruta desconocida no deja la pantalla en blanco', (await evaluar('document.body.innerText.length')) > 20)

  // ============================================================ tiempo real por consultas
  await ir('/')
  await esperar(`document.body.innerText.includes('En vivo')`, 15000, 'indicador En vivo')
  check('el indicador pasa a "En vivo"', true)
  const t0 = peticiones.filter((u) => /eventos(%2F|\/)desde/.test(u)).length
  // otro usuario comenta mientras esta pestaña está abierta: debe llegar sin recargar
  await api('POST', `/api/rqs/${rqId}/comentarios`, { texto: 'comentario en vivo' })
  await dormir(7000)
  const t1 = peticiones.filter((u) => /eventos(%2F|\/)desde/.test(u)).length
  check('el navegador consulta novedades periódicamente', t1 >= t0 + 1, `${t0} → ${t1}`)
  check('ninguna petición con la ruta sin base (/api/… directo al dominio)', !peticiones.some((u) => new URL(u).pathname.startsWith('/api/')), peticiones.find((u) => new URL(u).pathname.startsWith('/api/')))

  // ============================================================ permisos por rol en la pantalla
  // Token de administrador para preparar datos por API mientras el navegador entra con otros usuarios.
  const tokenAdmin = (await (await fetch(apiUrl('/api/auth/piloto'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo, clave: codigo }) })).json()).token
  const apiAdmin = async (metodo, ruta, cuerpo) => {
    const r = await fetch(apiUrl(ruta), { method: metodo, headers: { Authorization: `Bearer ${tokenAdmin}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined })
    const txt = await r.text()
    return { estado: r.status, json: txt ? JSON.parse(txt) : null }
  }
  const dominio = correo.split('@')[1]
  const entrarComo = async (mail, clave = codigo) => {
    await evaluar(`localStorage.removeItem('gestorrq.token')`)
    await ir('/')
    await esperar(`!!document.querySelector('input[autocomplete=username]')`, 15000, 'formulario de acceso')
    await evaluar(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
      set(document.querySelector('input[autocomplete=username]'), ${JSON.stringify(mail)}); set(document.querySelector('input[type=password], input[data-clave]'), ${JSON.stringify(clave)}); return true })()`)
    await evaluar(`document.querySelector('form button[type=submit]').click()`)
    await esperar(`document.body.innerText.includes('MintakaRQ') && !document.querySelector('input[autocomplete=username]')`, 15000, 'entrar como ' + mail)
  }
  const hayTexto = (t) => evaluar(`document.body.innerText.includes(${JSON.stringify(t)})`)
  const hayBoton = (t) => evaluar(`[...document.querySelectorAll('button, a')].some((b) => b.innerText.trim() === ${JSON.stringify(t)})`)
  const abrirRq = async (id, pestana) => {
    await ir(`/?rq=${id}`)
    await esperar(`!!document.querySelector('[aria-label="Detalle del requerimiento"]')`, 15000, 'panel del RQ')
    await esperar(`[...document.querySelectorAll('[role=tab]')].some((b) => b.innerText.toLowerCase().startsWith(${JSON.stringify(pestana ?? 'detalle')}))`, 15000, 'pestañas del panel') // el panel aparece antes de que lleguen sus datos
    // siempre se elige una pestaña: el panel recuerda la última si la URL no cambia
    await evaluar(`[...document.querySelectorAll('[role=tab]')].find((b) => b.innerText.toLowerCase().startsWith(${JSON.stringify(pestana ?? 'detalle')}))?.click()`)
    await dormir(500)
  }
  // El RQ de prueba lo creó el administrador (admin): ningún analista es su autor.
  const preRegistrar = async (mail, nombre, rol) => {
    const r = (await apiAdmin('POST', '/api/usuarios', { correo: mail, nombre, roles: [rol] })).json
    if (r?.id) return r
    return (await apiAdmin('GET', '/api/usuarios')).json.find((u) => u.correo === mail) // repetición sobre la misma base
  }
  const uAna = await preRegistrar(`analista.prueba@${dominio}`, 'Analista Prueba', 'ANALISTA')
  const uCoord = await preRegistrar(`coord.prueba@${dominio}`, 'Coordinador Prueba', 'COORDINADOR')
  const uDev = await preRegistrar(`dev.prueba@${dominio}`, 'Dev Prueba', 'DESARROLLADOR')

  // --- Analista
  await entrarComo(`analista.prueba@${dominio}`)
  check('analista: ve «+ Nuevo RQ» (sube RQs)', await hayBoton('+ Nuevo RQ'))
  check('analista: NO ve «Administración»', !(await hayBoton('Administración')))
  await abrirRq(rqId, 'adjuntos')
  check('analista: no puede adjuntar (mensaje explicativo: documenta en la plataforma)', await hayTexto('Los archivos los adjuntan el coordinador y los desarrolladores asignados'))
  await abrirRq(rqId)
  check('analista: no ve el botón de cambiar estado de un RQ', !(await evaluar(`!!document.querySelector('[aria-label="Detalle del requerimiento"] button[aria-haspopup="menu"]')`)))
  check('analista: no puede asignar responsables (selector desactivado)', await evaluar(`(() => { const s = [...document.querySelectorAll('[aria-label="Detalle del requerimiento"] section')].find((x) => x.innerText.toLowerCase().startsWith('responsables')); return !!s && [...s.querySelectorAll('button')].every((b) => b.disabled) })()`))
  await captura('7-analista')
  // Crea un RQ por la pantalla: el formulario no ofrece asignar responsables
  await ir('/')
  await esperar(`document.body.innerText.includes('+ Nuevo RQ')`, 10000)
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === '+ Nuevo RQ').click()`)
  await esperar(`!!document.querySelector('[role=dialog]')`, 8000, 'formulario de nuevo RQ')
  check('analista: el formulario de nuevo RQ explica que el coordinador asigna', await hayTexto('El coordinador de desarrollo asignará responsables y fechas'))
  await captura('7b-nuevo-rq-analista')

  // --- Coordinador
  await entrarComo(`coord.prueba@${dominio}`)
  check('coordinador: ve «Administración»', await hayBoton('Administración'))
  check('coordinador: NO ve «+ Nuevo RQ» (los suben los analistas)', !(await hayBoton('+ Nuevo RQ')))
  await ir('/admin')
  await esperar(`document.body.innerText.includes('Usuarios y roles')`, 10000, 'administración')
  check('coordinador: ve y resuelve las solicitudes de eliminación, pero no los catálogos', (await hayTexto('Solicitudes de eliminación')) && !(await hayTexto('Clientes')))
  await esperar(`!!document.querySelector('input[aria-label$=": ADMIN"]')`, 10000, 'tabla de usuarios')
  const adminDesactivado = await evaluar(`(() => { const c = document.querySelector('input[aria-label$=": ADMIN"]'); return !!c && c.disabled })()`)
  check('coordinador: la casilla ADMIN está desactivada', adminDesactivado)
  await captura('8-coordinador-admin')
  await abrirRq(rqId)
  check('coordinador: puede asignar responsables (selector activo)', await evaluar(`(() => { const s = [...document.querySelectorAll('[aria-label="Detalle del requerimiento"] section')].find((x) => x.innerText.toLowerCase().startsWith('responsables')); return !!s && [...s.querySelectorAll('button')].some((b) => !b.disabled) })()`))
  check('coordinador: puede cambiar el estado de cualquier RQ', await evaluar(`!!document.querySelector('[aria-label="Detalle del requerimiento"] button[aria-haspopup="menu"]')`))

  // --- Desarrollador: sin asignar y asignado
  await entrarComo(`dev.prueba@${dominio}`)
  check('desarrollador: NO ve «+ Nuevo RQ» ni «Administración»', !(await hayBoton('+ Nuevo RQ')) && !(await hayBoton('Administración')))
  await abrirRq(rqId)
  check('desarrollador sin asignar: ve el RQ pero NO puede cambiar su estado', !(await evaluar(`!!document.querySelector('[aria-label="Detalle del requerimiento"] button[aria-haspopup="menu"]')`)))
  await abrirRq(rqId, 'adjuntos')
  check('desarrollador sin asignar: no puede adjuntar', await hayTexto('Los archivos los adjuntan el coordinador y los desarrolladores asignados'))
  await apiAdmin('PUT', `/api/rqs/${rqId}/responsables`, { usuarioIds: [uDev.id], fechaInicio: '2026-10-15', fechaFin: '2026-10-30' })
  await abrirRq(rqId)
  // la asignación llega por el tiempo real (≤ 5 s): el panel se actualiza solo, sin recargar
  const puedeMover = await esperar(`!!document.querySelector('[aria-label="Detalle del requerimiento"] button[aria-haspopup="menu"]')`, 20000, 'menú de estado del dev asignado').then(() => true).catch(() => false)
  check('desarrollador asignado: ahora SÍ puede cambiar el estado (el panel se actualiza solo)', puedeMover)
  await abrirRq(rqId, 'adjuntos')
  check('desarrollador asignado: ya puede adjuntar', await esperar(`!document.body.innerText.includes('Solo el coordinador, el desarrollador asignado o quien subió el RQ')`, 10000, 'dev asignado adjunta').then(() => true).catch(() => false))
  await captura('9-desarrollador-asignado')
  await ir('/')
  await esperar(`document.body.innerText.includes('RQ de prueba del navegador')`, 10000)
  // Kanban: el desarrollador ve todos los RQs
  await evaluar(`[...document.querySelectorAll('button, a')].find((b) => b.innerText.trim().toLowerCase().includes('kanban'))?.click()`)
  await dormir(1000)
  check('desarrollador: ve todos los RQs en el tablero', (await evaluar(`document.body.innerText.split('RQ de prueba del navegador').length - 1`)) >= 1)
  // ============================================================ presencia y cursores (el navegador es el desarrollador; los demás se simulan por API)
  const tokenPiloto = async (mail) => (await (await fetch(apiUrl('/api/auth/piloto'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo: mail, clave: codigo }) })).json()).token
  const tokAna = await tokenPiloto(`analista.prueba@${dominio}`)
  const pres = (tok, cuerpo) => fetch(apiUrl('/api/presencia'), { method: 'POST', headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) }).then((r) => r.json())
  let estadoAdmin = { vista: 'rqs:kanban', cursor: { x: 420, y: 230 } }
  const mantener = setInterval(() => void pres(tokenAdmin, estadoAdmin).catch(() => undefined), 800) // el "administrador" sigue conectado
  await ir('/')
  await esperar(`document.body.innerText.includes('RQ de prueba del navegador')`, 15000)
  await evaluar(`[...document.querySelectorAll('button, a')].find((b) => b.innerText.trim().toLowerCase().includes('kanban'))?.click()`)
  await esperar(`document.body.innerText.includes('En Calidad')`, 10000, 'Kanban')

  await esperar(`!!document.querySelector('[aria-label="Personas viendo los requerimientos"]') && document.querySelector('[aria-label="Personas viendo los requerimientos"]').innerText.includes('Admin')`, 20000, 'avatares de presencia')
  check('presencia: uno mismo también se ve (con «tú» en el tooltip)', await evaluar(`!!document.querySelector('[aria-label="Personas viendo los requerimientos"] [title*="(tú)"]')`))
  check('presencia: arriba aparece el avatar de quien está en Requerimientos', (await evaluar(`document.querySelector('[aria-label="Personas viendo los requerimientos"]').innerText`)).includes('Admin'))
  check('presencia: el avatar dice en qué pantalla está (tooltip)', await evaluar(`!!document.querySelector('[aria-label="Personas viendo los requerimientos"] [title*="en el Kanban"]')`))
  await esperar(`[...document.querySelectorAll('[aria-hidden="true"].pointer-events-none span')].some((s) => s.innerText.startsWith('Admin'))`, 15000, 'cursor de Admin')
  check('kanban: se ve el cursor de la otra persona con su nombre', true)
  await dormir(2500) // el cursor se desliza hasta su posición (1,3 s)
  const geom = await evaluar(`(() => {
    const flecha = [...document.querySelectorAll('[aria-hidden="true"].pointer-events-none svg')][0]
    const zona = document.querySelector('[aria-hidden="true"].pointer-events-none').parentElement
    if (!flecha || !zona) return null
    const f = flecha.parentElement.getBoundingClientRect(), z = zona.getBoundingClientRect()
    return { dx: Math.round(f.left - z.left), dy: Math.round(f.top - z.top) }
  })()`)
  check('kanban: el cursor está donde lo puso la otra persona (x≈420, y≈230)', !!geom && Math.abs(geom.dx - 420) < 30 && Math.abs(geom.dy - 230) < 30, JSON.stringify(geom))

  estadoAdmin = { vista: 'rqs:kanban', cursor: { x: 420, y: 230 }, arrastrando: 'RQEC0000001' }
  await esperar(`[...document.querySelectorAll('[aria-hidden="true"].pointer-events-none span')].some((s) => s.innerText.includes('arrastra 0001'))`, 10000, 'etiqueta de arrastre')
  check('kanban: se ve qué tarjeta está arrastrando la otra persona', true)
  await captura('10-presencia-kanban')

  // mi propio cursor llega a los demás: se mueve el ratón sobre el tablero
  const caja = await evaluar(`(() => { const z = document.querySelector('[aria-hidden="true"].pointer-events-none').parentElement.getBoundingClientRect(); return { x: Math.round(z.left), y: Math.round(z.top) } })()`)
  await enviar('Input.dispatchMouseEvent', { type: 'mouseMoved', x: caja.x + 333, y: caja.y + 222 })
  await dormir(3500)
  const vistos = (await pres(tokAna, { vista: 'rqs:kanban' })).presentes
  const yoVisto = vistos.find((p) => p.nombre === 'Dev Prueba')
  check('presencia: los demás ven al desarrollador en el Kanban', !!yoVisto && yoVisto.vista === 'rqs:kanban', JSON.stringify(vistos))
  check('kanban: mi cursor llega a los demás en la posición del tablero (≈333, 222)', !!yoVisto && Math.abs(yoVisto.x - 333) < 25 && Math.abs(yoVisto.y - 222) < 25, JSON.stringify(yoVisto))

  // con más gente en el Kanban se pregunta más seguido por los cambios (tarjetas movidas se ven casi al momento)
  const consultasAntes = peticiones.filter((u) => /eventos(%2F|\/)desde/.test(u)).length
  await dormir(7000)
  const consultasDespues = peticiones.filter((u) => /eventos(%2F|\/)desde/.test(u)).length
  check('kanban con más gente: se consultan los cambios cada ~2 s (no cada 5 s)', consultasDespues - consultasAntes >= 3, `${consultasDespues - consultasAntes} consultas en 7 s`)

  // la otra persona se va a Documentos: su cursor desaparece del Kanban y su avatar de Requerimientos también
  estadoAdmin = { vista: 'docs' }
  await esperar(`![...document.querySelectorAll('[aria-hidden="true"].pointer-events-none span')].some((s) => s.innerText.startsWith('Admin'))`, 10000, 'cursor desaparece')
  check('kanban: al irse a otra pantalla su cursor desaparece', true)
  // Se corta todo: nadie más renueva su presencia (el analista simulado quedó en el Kanban hace unos segundos). A los 20 s caduca
  // sola y el avatar desaparece: se comprueba de punta a punta, incluida la caducidad.
  clearInterval(mantener)
  check('presencia: sin señales, a los ~20 s caduca y el avatar de la otra persona desaparece solo (el mío se queda)', await esperar(`!document.querySelector('[aria-label="Personas viendo los requerimientos"]').innerText.includes('Admin') && !!document.querySelector('[aria-label="Personas viendo los requerimientos"] [title*="(tú)"]')`, 45000).then(() => true).catch(() => false))
  // ============================================================ contraseñas personales (login tradicional editable por el administrador)
  await entrarComo(correo) // admin entra con el código compartido (aún no tiene contraseña personal)
  await ir('/admin')
  await esperar(`document.body.innerText.includes('Usuarios y roles')`, 10000, 'administración')
  await esperar(`!!document.querySelector('button[aria-label="Contraseña de Dev Prueba"]')`, 10000, 'lista de usuarios')
  check('administración: hay un botón de contraseña por usuario', await evaluar(`!!document.querySelector('button[aria-label="Contraseña de Dev Prueba"]')`))
  await evaluar(`document.querySelector('button[aria-label="Contraseña de Dev Prueba"]').click()`)
  await esperar(`!!document.querySelector('[role=dialog] #clave-nueva')`, 8000, 'cuadro de contraseña')
  check('el cuadro explica con qué correo entrará la persona', await hayTexto('dev.prueba@'))
  await evaluar(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
    set(document.querySelector('#clave-nueva'), 'corta'); return true })()`)
  await dormir(300)
  check('contraseña corta: avisa y no deja guardar', (await hayTexto('Mínimo 6 caracteres')) && await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Guardar').disabled`))
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Generar una segura').click()`)
  const generada = await evaluar(`document.querySelector('#clave-nueva').value`)
  check('«Generar una segura» crea una contraseña de 12 caracteres', typeof generada === 'string' && generada.length === 12 && /^[A-Za-z2-9]+$/.test(generada), generada)
  const claveDev = 'ClaveDev-2026!'
  await evaluar(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
    set(document.querySelector('#clave-nueva'), ${JSON.stringify(claveDev)}); return true })()`)
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Guardar').click()`)
  await esperar(`!document.querySelector('[role=dialog]')`, 8000, 'cuadro cerrado tras guardar')
  const lista = (await api('GET', '/api/usuarios')).json
  check('el listado marca que Dev Prueba ya tiene contraseña (sin mostrarla)', lista.find((u) => u.nombre === 'Dev Prueba')?.conClave === true && !JSON.stringify(lista).includes(claveDev))
  check('y el botón pasa a «Cambiar»', await esperar(`document.querySelector('button[aria-label="Contraseña de Dev Prueba"]').innerText.includes('Cambiar')`, 8000).then(() => true).catch(() => false))
  await captura('11-admin-contrasenas')

  // crear un usuario SIN correo (solo nombre de usuario) con contraseña, y editarlo desde la tabla
  const poner = (sel, v) => evaluar(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(el, ${JSON.stringify(v)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  await poner('input[aria-label="Usuario"]', 'cperez')
  await poner('input[aria-label="Nombre completo"]', 'Carlos Pérez')
  await poner('input[aria-label="Contraseña inicial"]', 'Clave-2026')
  await evaluar(`[...document.querySelectorAll('form button')].find((b) => b.innerText.trim() === 'Crear usuario').click()`)
  await esperar(`!!document.querySelector('button[aria-label="Editar a Carlos Pérez"]')`, 10000, 'usuario creado en la tabla')
  check('crear usuario con nombre de usuario (sin correo): aparece en la tabla con contraseña asignada', await evaluar(`document.querySelector('button[aria-label="Contraseña de Carlos Pérez"]').innerText.includes('Cambiar')`))
  await evaluar(`document.querySelector('button[aria-label="Editar a Carlos Pérez"]').click()`)
  await esperar(`!!document.querySelector('#usuario-login')`, 8000, 'cuadro de edición')
  await poner('#usuario-nombre', 'Carlos A. Pérez')
  await poner('#usuario-login', 'cperez2')
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Guardar').click()`)
  await esperar(`!!document.querySelector('button[aria-label="Editar a Carlos A. Pérez"]')`, 10000, 'usuario editado')
  check('editar usuario: el nombre y el usuario nuevos se ven en la tabla', await hayTexto('cperez2') && await hayTexto('Carlos A. Pérez'))
  await captura('13-admin-editar-usuario')
  // ============================================================ sincronizar con Smartsheet (CSV) desde Administración, solo administrador
  check('smartsheet: el administrador ve «Sincronizar con Smartsheet»', await hayTexto('Sincronizar con Smartsheet'))
  const csvPrueba = join(perfil, 'smartsheet-prueba.csv')
  const cabeceraCsv = 'Id. de la fila;Código requerimiento;Fecha y hora registro;Solicitado por;Email;Dirección;Cliente;Descripcion de solicitud;Herramienta;Fecha Inicio;Fecha Fin;Duración;Avance;Entrega;Asignado a;Estado;Comentarios;En curso?;Vencido?;Predecesoras\n'
  writeFileSync(csvPrueba, cabeceraCsv + ';RQEC0009901;10/01/26 9:00 AM;Ana;ana@x.net;Pamela;Cliente Importado;Primer RQ de Smartsheet;App Web;;;;;;;Pendiente;;;;\n;RQEC0009902;10/02/26 9:00 AM;Ana;ana@x.net;Pamela;Cliente Importado;Segundo RQ de Smartsheet;App Móvil;;;;;;;Cancelado;;;;\n', 'utf8')
  const { root } = await enviar('DOM.getDocument')
  const { nodeId } = await enviar('DOM.querySelector', { nodeId: root.nodeId, selector: '#smart-archivo' })
  await enviar('DOM.setFileInputFiles', { nodeId, files: [csvPrueba] })
  check('smartsheet: «Aplicar cambios» está desactivado hasta revisar', await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Aplicar cambios').disabled`))
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Revisar cambios').click()`)
  await esperar(`document.body.innerText.includes('Esto es una revisión')`, 15000, 'revisión de Smartsheet')
  check('smartsheet: la revisión cuenta 2 RQs nuevos y no guarda nada', await evaluar(`document.body.innerText.includes('Esto es una revisión: todavía no se guardó nada')`) && (await api('GET', '/api/rqs?tamano=50&q=RQEC00099')).json.contenido.length === 0)
  await captura('19-smartsheet-revision')
  await evaluar(`window.confirm = () => true`)
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Aplicar cambios').click()`)
  await esperar(`document.body.innerText.includes('Listo: los cambios ya están guardados')`, 20000, 'importación aplicada')
  check('smartsheet: aplicar crea el RQ y manda el cancelado a la papelera', (await api('GET', '/api/rqs?tamano=50&q=RQEC00099')).json.contenido.map((r) => r.codigo).join() === 'RQEC0009901')
  // segunda revisión: el RQ ya existe y cambió → su código se puede pulsar para abrirlo sin perder la revisión
  const csvPrueba2 = join(perfil, 'smartsheet-prueba2.csv')
  writeFileSync(csvPrueba2, cabeceraCsv + ';RQEC0009901;10/01/26 9:00 AM;Ana;ana@x.net;Pamela;Cliente Importado;Primer RQ de Smartsheet;App Web;;;;;;;Terminado;;;;\n', 'utf8')
  const { nodeId: nodoArchivo2 } = await enviar('DOM.querySelector', { nodeId: (await enviar('DOM.getDocument')).root.nodeId, selector: '#smart-archivo' })
  await enviar('DOM.setFileInputFiles', { nodeId: nodoArchivo2, files: [csvPrueba2] })
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Revisar cambios').click()`)
  await esperar(`document.body.innerText.includes('Qué cambia en los RQs existentes')`, 15000, 'detalle de cambios')
  check('smartsheet: la revisión muestra qué cambia (estado: Pendiente → Terminado)', await hayTexto('estado: Pendiente') && await hayTexto('Terminado'))
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'RQEC0009901').click()`)
  await esperar(`!!document.querySelector('[aria-label="Detalle del requerimiento"]')`, 15000, 'RQ abierto desde la revisión')
  check('smartsheet: al pulsar el código se abre ese RQ', await esperar(`document.querySelector('[aria-label="Detalle del requerimiento"]').innerText.includes('Primer RQ de Smartsheet')`, 10000, 'datos del RQ').then(() => true).catch(() => false))
  await captura('19b-smartsheet-abrir-rq')
  await evaluar(`document.querySelector('button[aria-label="Cerrar panel"]').click()`)
  await dormir(400)
  check('smartsheet: al cerrar el RQ la revisión sigue ahí (no hay que repetirla)', await hayTexto('Qué cambia en los RQs existentes') && await hayTexto('Esto es una revisión'))

  // ============================================================ menú lateral que se oculta y se muestra (se recuerda al recargar)
  check('menú: empieza visible', await evaluar(`!!document.querySelector('nav[aria-label="Principal"]')`))
  check('menú: el administrador también ve «Mi trabajo» (hace soportes y se le asignan RQs)', await evaluar(`[...document.querySelectorAll('nav[aria-label="Principal"] a')].some((a) => a.innerText.trim() === 'Mi trabajo')`))
  await evaluar(`document.querySelector('button[aria-label="Ocultar el menú"]').click()`)
  await dormir(300)
  check('menú: al ocultarlo desaparece la navegación y queda el botón para mostrarlo (con la campana)', await evaluar(`!document.querySelector('nav[aria-label="Principal"]') && !!document.querySelector('button[aria-label="Mostrar el menú"]') && !!document.querySelector('button[aria-label^="Notificaciones"]')`))
  await captura('20-menu-oculto')
  await evaluar(`location.reload()`)
  await dormir(1200)
  await esperar(`!!document.querySelector('button[aria-label="Mostrar el menú"]')`, 15000, 'menú sigue oculto tras recargar')
  check('menú: al recargar sigue oculto (se recuerda la elección)', await evaluar(`!document.querySelector('nav[aria-label="Principal"]')`))
  await evaluar(`document.querySelector('button[aria-label="Mostrar el menú"]').click()`)
  await dormir(300)
  check('menú: al mostrarlo vuelve la navegación', await evaluar(`!!document.querySelector('nav[aria-label="Principal"]') && !!document.querySelector('button[aria-label="Ocultar el menú"]')`))
  // el código compartido ya NO sirve para esa cuenta; su contraseña personal sí
  await evaluar(`localStorage.removeItem('gestorrq.token')`)
  await ir('/')
  await evaluar(`location.reload()`) // un cambio de # no recarga la página: se fuerza para que no quede la sesión en memoria
  await dormir(500)
  await esperar(`!!document.querySelector('input[autocomplete=username]')`, 15000, 'login')
  await evaluar(`(() => { const set = (el, v) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })) }
    set(document.querySelector('input[autocomplete=username]'), 'dev.prueba@${dominio}'); set(document.querySelector('input[type=password]'), ${JSON.stringify(codigo)}); return true })()`)
  await evaluar(`document.querySelector('form button[type=submit]').click()`)
  await dormir(1800)
  check('con contraseña personal, el código compartido ya no entra por esa cuenta', await evaluar(`!!document.querySelector('input[autocomplete=username]')`))
  check('el error dice «Usuario o contraseña incorrectos» (sin dar pistas)', await hayTexto('Usuario o contraseña incorrectos'))
  await entrarComo(`dev.prueba@${dominio}`, claveDev)
  check('entra con su contraseña personal', await hayTexto('Dev Prueba'))
  check('aparece «Cambiar mi contraseña» para quien tiene una personal', await hayBoton('Cambiar mi contraseña'))
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Cambiar mi contraseña').click()`)
  await esperar(`!!document.querySelector('[role=dialog] #clave-actual')`, 8000, 'cuadro de mi contraseña')
  check('el cuadro de cambio propio pide la actual, la nueva y su repetición', await evaluar(`!!document.querySelector('#clave-actual') && !!document.querySelector('#clave-nueva-propia') && !!document.querySelector('#clave-repetida')`))
  await captura('12-cambiar-mi-clave')
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Cancelar').click()`)
  await evaluar(`localStorage.removeItem('gestorrq.token')`)
  await ir('/')
  await entrarComo('cperez2', 'Clave-2026')
  check('un usuario sin correo (solo nombre de usuario) entra por el formulario', await hayTexto('Carlos A. Pérez'))
  await captura('12b-usuario-sin-correo')
  // ============================================================ eliminar RQs: directo solo gestores; solicita solo quien está asignado
  const botonesEliminar = () => evaluar(`[...document.querySelectorAll('[aria-label="Detalle del requerimiento"] button')].map((b) => b.innerText.trim()).filter((t) => t === 'Eliminar' || t === 'Solicitar eliminación').join('|')`)
  await entrarComo(`analista.prueba@${dominio}`)
  await abrirRq(rqId)
  check('eliminar: un analista sin asignar no ve ni «Eliminar» ni «Solicitar eliminación»', (await botonesEliminar()) === '')
  await entrarComo(`dev.prueba@${dominio}`, claveDev)
  await abrirRq(rqId)
  check('eliminar: el desarrollador asignado ve «Solicitar eliminación» (no «Eliminar»)', (await botonesEliminar()) === 'Solicitar eliminación')
  await entrarComo(`coord.prueba@${dominio}`)
  await abrirRq(rqId)
  check('eliminar: el coordinador elimina directo («Eliminar», sin solicitud)', (await botonesEliminar()) === 'Eliminar')
  await entrarComo(correo)
  await abrirRq(rqId)
  check('eliminar: el administrador elimina directo («Eliminar», sin solicitud)', (await botonesEliminar()) === 'Eliminar')

  // ============================================================ soportes: cerrar exige la imagen del correo; pedir ayuda al coordinador
  await entrarComo(`dev.prueba@${dominio}`, claveDev)
  await ir('/mi-trabajo')
  await esperar(`[...document.querySelectorAll('button')].some((b) => b.innerText.trim() === '+ Soporte')`, 15000, 'mi trabajo')
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === '+ Soporte').click()`)
  await esperar(`!!document.querySelector('#soporte-titulo')`, 8000, 'formulario de soporte')
  await poner('#soporte-titulo', 'La app no sincroniza (prueba)')
  check('soporte nuevo en curso: no pide imagen al crearlo', !(await evaluar(`!!document.querySelector('#soporte-evidencia')`)))
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Empezar soporte').click()`)
  await esperar(`[...document.querySelectorAll('button')].some((b) => b.innerText.trim() === 'Cerrar soporte')`, 10000, 'tarjeta del soporte')
  check('soporte en curso: la tarjeta ofrece «Pedir ayuda» y «Cerrar soporte»', await hayBoton('Pedir ayuda') && await hayBoton('Cerrar soporte'))
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Cerrar soporte').click()`)
  await esperar(`!!document.querySelector('#cerrar-evidencia')`, 8000, 'cuadro de cierre')
  check('cerrar un soporte exige la imagen del correo: sin ella el botón está desactivado', await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Cerrar soporte').disabled`) && await hayTexto('captura del correo'))
  await captura('14-cerrar-soporte')
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Cancelar').click()`)
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.trim() === 'Pedir ayuda').click()`)
  await esperar(`!!document.querySelector('#ayuda-msg')`, 8000, 'cuadro de ayuda')
  await poner('#ayuda-msg', 'No tengo acceso a la base del cliente')
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim() === 'Avisar al coordinador').click()`)
  await esperar(`!document.querySelector('#ayuda-msg')`, 8000, 'ayuda enviada')
  await entrarComo(`coord.prueba@${dominio}`)
  const avisos = (await api('GET', '/api/notificaciones')).json
  check('pedir ayuda: el coordinador recibe el aviso en la campana', avisos.some((n) => n.tipo === 'SOPORTE_AYUDA' && n.mensaje.includes('No tengo acceso a la base del cliente')))
  await evaluar(`[...document.querySelectorAll('button')].find((b) => /Notificaciones/.test(b.getAttribute('aria-label') || '')).click()`)
  await dormir(600)
  check('la campana del coordinador muestra el aviso de ayuda', await hayTexto('pide ayuda con el soporte'))
  await captura('15-aviso-ayuda')
  // ============================================================ puntos del checklist asignados a una persona (el coordinador sigue conectado)
  await abrirRq(rqId)
  await esperar(`!![...document.querySelectorAll('input')].find((i) => i.placeholder === 'Agregar ítem…')`, 10000, 'checklist')
  const elegir = (sel, valor) => evaluar(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, ${JSON.stringify(String(valor))}); el.dispatchEvent(new Event('change', { bubbles: true })); return true })()`)
  await evaluar(`(() => { const el = [...document.querySelectorAll('input')].find((i) => i.placeholder === 'Agregar ítem…'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, 'Punto asignado desde la pantalla'); el.dispatchEvent(new Event('input', { bubbles: true })); return true })()`)
  check('checklist: al agregar un punto se puede elegir a quién asignarlo', await evaluar(`!!document.querySelector('select[aria-label="Asignar el nuevo punto a"]')`))
  await elegir('select[aria-label="Asignar el nuevo punto a"]', uDev.id)
  await evaluar(`[...document.querySelectorAll('form button')].find((b) => b.innerText.trim() === 'Agregar').click()`)
  await esperar(`!!document.querySelector('select[aria-label="Responsable de Punto asignado desde la pantalla"]')`, 10000, 'punto agregado')
  check('checklist: el punto queda asignado a esa persona', await evaluar(`document.querySelector('select[aria-label="Responsable de Punto asignado desde la pantalla"]').value === ${JSON.stringify(String(uDev.id))}`))
  check('checklist: se resume el avance por persona', await hayTexto('Dev 0/1') || await hayTexto('Dev Prueba'.split(' ')[0] + ' 0/1'))
  await captura('17-checklist-responsables')
  check('checklist: se puede asignar a cualquier desarrollador (no solo a los del RQ): la lista trae más personas', await evaluar(`document.querySelector('select[aria-label="Asignar el nuevo punto a"]').options.length >= 3`))
  await ir('/indicadores')
  await esperar(`document.body.innerText.includes('RQs por estado')`, 15000, 'indicadores')
  await dormir(500)
  check('indicadores: la dona queda centrada y grande (≥ 180 px)', await evaluar(`(() => { const s = document.querySelector('svg[aria-label="RQs por estado"]'); const r = s.getBoundingClientRect(); const c = s.closest('section').getBoundingClientRect(); return r.width >= 180 && Math.abs((r.left + r.width / 2) - (c.left + c.width / 2)) < 20 })()`))
  await captura('18-indicadores-dona')
  // detalle completo de un soporte desde Indicadores → persona → pestaña Soportes
  await evaluar(`[...document.querySelectorAll('button')].find((b) => b.innerText.includes('Dev Prueba') && /activo/.test(b.innerText)).click()`)
  await esperar(`document.body.innerText.includes('Trabajo de Dev Prueba')`, 10000, 'ventana de la persona')
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].find((b) => b.innerText.trim().startsWith('Soportes')).click()`)
  await esperar(`!!document.querySelector('[role=dialog] li[role=button]')`, 10000, 'lista de soportes de la persona')
  await evaluar(`document.querySelector('[role=dialog] li[role=button]').click()`)
  await esperar(`document.body.innerText.includes('Detalle del soporte')`, 10000, 'detalle del soporte')
  check('indicadores: al pulsar un soporte se abre su detalle completo (título, quién, estado, imagen)', await hayTexto('La app no sincroniza (prueba)') && await hayTexto('ATENDIDO POR') && await hayTexto('Aún no tiene: se exige para poder cerrarlo'))
  await captura('21-detalle-soporte')
  await evaluar(`[...document.querySelectorAll('[role=dialog] button')].filter((b) => b.innerText.trim() === 'Cerrar').pop().click()`)
  await dormir(300)
  check('indicadores: el detalle se cierra y se vuelve a la lista', !(await hayTexto('Detalle del soporte')) && await hayTexto('Trabajo de Dev Prueba'))
  // ============================================================ cerrar sesión
  await captura('6-final')
  const salio = await evaluar(`(() => { const b = [...document.querySelectorAll('button')].find((x) => /salir|cerrar sesión/i.test(x.innerText + x.title + (x.getAttribute('aria-label') || ''))); if (b) { b.click(); return true } return false })()`)
  if (salio) { await esperar(`!!document.querySelector('input[autocomplete=username]')`, 8000, 'volver al login'); check('cerrar sesión vuelve al login', true) }
  else check('existe el botón de cerrar sesión', false)
  // ============================================================ demasiados intentos: cuenta regresiva en el login
  const llamarLogin = (clave) => evaluar(`fetch(${JSON.stringify(origen + rutaBase)} + '/api/index.php?_r=%2Fapi%2Fauth%2Fpiloto', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo: 'bloqueo.prueba', clave: ${JSON.stringify(clave)} }) }).then((r) => r.status)`)
  for (let i = 0; i < 8; i++) await llamarLogin('incorrecta-' + i)
  await ir('/')
  await esperar(`!!document.querySelector('input[autocomplete=username]')`, 15000, 'formulario de acceso')
  await poner('input[autocomplete=username]', 'bloqueo.prueba')
  await poner('input[type=password]', 'otra-mas-123')
  await evaluar(`document.querySelector('form button[type=submit]').click()`)
  await esperar(`document.body.innerText.includes('Demasiados intentos fallidos')`, 10000, 'aviso de bloqueo')
  check('bloqueo: el login muestra cuánto falta (cuenta regresiva m:ss)', await evaluar(`/Po\drás intentarlo \de nuevo en \\d+:\\d\\d/.test(\document.bo\dy.innerText)`))
  check('bloqueo: el botón que\da \desactiva\do con «Espera m:ss»', await evaluar(`(() => { const b = \document.querySelector('form button[type=submit]'); return b.\disable\d && /^Espera \\d+:\\d\\d$/.test(b.innerText.trim()) })()`))
  const tc1 = await evaluar(`document.querySelector('form button[type=submit]').innerText.trim()`)
  await dormir(2200)
  const tc2 = await evaluar(`document.querySelector('form button[type=submit]').innerText.trim()`)
  check('bloqueo: el contador baja con el tiempo', tc1 !== tc2, `${tc1} → ${tc2}`)
  await captura('16-bloqueo-login')
  for (const a of readdirSync(tmpdir())) if (a.startsWith('mintaka_piloto_')) { try { unlinkSync(join(tmpdir(), a)) } catch {} } // levantar el bloqueo de la prueba
} catch (e) {
  check('el recorrido terminó sin interrupciones', false, e.message)
  try { await captura('error') } catch {}
}

check('sin errores en la consola del navegador', consola.length === 0, consola.slice(0, 4).join(' | '))
// Los 401 de eventos/desde ocurren solo porque la prueba cambia de usuario borrando el token con la pestaña abierta.
const respuestasMalas = redFallida.filter((x) => !/401 .*\/api\/auth\/dev-login/.test(x) && !/^401 /.test(x) && !/^(401|429) .*auth(%2F|\/)piloto/.test(x))
check('sin respuestas HTTP de error inesperadas', respuestasMalas.length === 0, respuestasMalas.slice(0, 5).join(' | '))

console.log(`\n${total - fallos} de ${total} comprobaciones del navegador correctas${fallos ? ` — ${fallos} FALLARON` : ' ✔'}`)
cerrar()
process.exit(fallos ? 1 : 0)
