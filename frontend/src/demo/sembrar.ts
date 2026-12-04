/**
 * Datos de ejemplo de la DEMO. Se crean con la propia API (como lo haría el equipo desde la app), así el historial, las
 * notificaciones, la actividad y los indicadores salen coherentes. Las fechas son relativas al día en que se abre la demo.
 * Personas, clientes y requerimientos son inventados.
 */
import type { Peticion, Respuesta } from './php-worker'

type Atender = (p: Peticion) => Promise<Respuesta>
type Estado = 'PENDIENTE' | 'ASIGNADO' | 'EN_DESARROLLO' | 'CALIDAD' | 'TERMINADO'

const ORDEN: Estado[] = ['PENDIENTE', 'ASIGNADO', 'EN_DESARROLLO', 'CALIDAD', 'TERMINADO']

/** Fecha local a n días de hoy, AAAA-MM-DD. */
function dia(n: number) {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const doc = (...bloques: object[]) => ({ type: 'doc', content: bloques })
const titulo = (texto: string) => ({ type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: texto }] })
const parrafo = (texto: string) => ({ type: 'paragraph', content: [{ type: 'text', text: texto }] })
const lista = (...items: string[]) => ({ type: 'bulletList', content: items.map((t) => ({ type: 'listItem', content: [parrafo(t)] })) })

export async function sembrar(atender: Atender) {
  const enc = new TextEncoder()
  const dec = new TextDecoder()
  const tokens: Record<string, string> = {}

  async function api<T = any>(quien: string | null, method: string, ruta: string, cuerpo?: unknown): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (quien) headers.authorization = 'Bearer ' + tokens[quien]
    let body: Uint8Array | undefined
    if (cuerpo !== undefined) {
      headers['content-type'] = 'application/json'
      body = enc.encode(JSON.stringify(cuerpo))
    }
    const i = ruta.indexOf('?')
    const url = '/api/index.php?_r=' + encodeURIComponent(i < 0 ? ruta : ruta.slice(0, i)) + (i < 0 ? '' : '&' + ruta.slice(i + 1))
    const r = await atender({ url, method, headers, body })
    const texto = dec.decode(r.body)
    if (r.status >= 400) throw new Error(`${method} ${ruta} → ${r.status} ${texto}`)
    return (texto ? JSON.parse(texto) : null) as T
  }
  /** Un paso que falla no tumba la demo: se avisa en la consola y se sigue. */
  async function paso(nombre: string, fn: () => Promise<unknown>) {
    try {
      await fn()
    } catch (e) {
      console.warn('[demo] no se pudo sembrar:', nombre, e)
    }
  }
  const entrar = async (alias: string, correo: string) => {
    tokens[alias] = (await api<{ token: string }>(null, 'POST', '/api/auth/dev-login', { correo })).token
  }

  // ------------------------------------------------------------------ personas
  await entrar('admin', 'admin@dev.local')
  const ids: Record<string, number> = {}
  for (const u of await api<{ id: number; correo: string }[]>('admin', 'GET', '/api/usuarios')) ids[u.correo.split('@')[0]] = u.id
  for (const [alias, nombre, rol] of [
    ['coord', 'Carmen Coordinadora', 'COORDINADOR'],
    ['comercial', 'Raúl Comercial', 'COMERCIAL'],
    ['mateo', 'Mateo Mendoza', 'DESARROLLADOR'],
    ['lucia', 'Lucía Paredes', 'DESARROLLADOR'],
  ]) {
    ids[alias] = (await api<{ id: number }>('admin', 'POST', '/api/usuarios', { correo: `${alias}@dev.local`, nombre, roles: [rol] })).id
  }
  for (const alias of ['coord', 'analista', 'comercial', 'dev', 'mateo', 'lucia', 'qa']) await entrar(alias, `${alias}@dev.local`)

  // ------------------------------------------------------------------ catálogos
  const clientes: number[] = []
  for (const nombre of ['Distribuidora Andina', 'Farmacias del Pacífico', 'Supermercados La Costa', 'Ferretería El Tornillo']) {
    clientes.push((await api<{ id: number }>('analista', 'POST', '/api/clientes', { nombre })).id)
  }
  const herramientas = await api<{ id: number; nombre: string }[]>('admin', 'GET', '/api/herramientas')
  const WEB = herramientas.find((h) => h.nombre === 'App Web')!.id
  const MOVIL = herramientas.find((h) => h.nombre === 'App Móvil')!.id

  // ------------------------------------------------------------------ requerimientos
  const ESTADO_ID: Record<Estado, number> = Object.fromEntries(
    (await api<{ estados: { id: number; codigo: Estado }[] }>('admin', 'GET', '/api/flujo')).estados.map((e) => [e.codigo, e.id]),
  ) as Record<Estado, number>

  type Def = { t: string; por: string; cli: number; h: number[]; hasta: Estado; resp?: string[]; ini?: number; fin?: number }
  const defs: Def[] = [
    { t: 'Reporte de ventas por zona en el panel', por: 'analista', cli: 0, h: [WEB], hasta: 'TERMINADO', resp: ['dev'], ini: -24, fin: -10 },
    { t: 'Panel de indicadores para gerencia', por: 'analista', cli: 1, h: [WEB], hasta: 'TERMINADO', resp: ['mateo'], ini: -18, fin: -6 },
    { t: 'Avisar al supervisor cuando un local no fue visitado', por: 'analista', cli: 2, h: [MOVIL, WEB], hasta: 'CALIDAD', resp: ['lucia'], ini: -9, fin: 1 },
    { t: 'Subir las fotos más rápido con conexión lenta', por: 'comercial', cli: 0, h: [MOVIL], hasta: 'CALIDAD', resp: ['dev'], ini: -7, fin: 2 },
    { t: 'Modo sin conexión para el registro de pedidos', por: 'analista', cli: 2, h: [MOVIL, WEB], hasta: 'EN_DESARROLLO', resp: ['dev', 'mateo'], ini: -5, fin: 9 },
    { t: 'Exportar el inventario a Excel', por: 'analista', cli: 3, h: [WEB], hasta: 'EN_DESARROLLO', resp: ['mateo'], ini: -10, fin: -1 },
    { t: 'Corregir el cálculo de descuentos por volumen', por: 'comercial', cli: 1, h: [WEB], hasta: 'EN_DESARROLLO', resp: ['lucia'], ini: -3, fin: 2 },
    { t: 'Cambiar el logo y los colores de la app', por: 'comercial', cli: 1, h: [MOVIL], hasta: 'ASIGNADO', resp: ['mateo'], ini: 1, fin: 4 },
    { t: 'Validar el RUC al crear clientes', por: 'analista', cli: 3, h: [WEB], hasta: 'ASIGNADO', resp: ['lucia'], ini: 2, fin: 6 },
    { t: 'Filtro por fecha en el historial de visitas', por: 'analista', cli: 0, h: [WEB], hasta: 'PENDIENTE' },
    { t: 'Firma del cliente al entregar el pedido', por: 'comercial', cli: 2, h: [MOVIL], hasta: 'PENDIENTE' },
    { t: 'Recordatorio por correo de cobros vencidos', por: 'analista', cli: 3, h: [WEB], hasta: 'PENDIENTE' },
  ]
  const rq: number[] = []

  for (const d of defs) {
    await paso(d.t, async () => {
      const creado = await api<{ rq: { id: number } }>(d.por, 'POST', '/api/rqs', { titulo: d.t, clienteId: clientes[d.cli], herramientaIds: d.h })
      const id = creado.rq.id
      rq.push(id)
      if (!d.resp) return
      const asignado = await api<any>('coord', 'PUT', `/api/rqs/${id}/responsables`, {
        usuarioIds: d.resp.map((a) => ids[a]), fechaInicio: dia(d.ini!), fechaFin: dia(d.fin!),
      })
      let actual: Estado = (asignado.rq ?? asignado).estado.codigo
      while (ORDEN.indexOf(actual) < ORDEN.indexOf(d.hasta)) {
        const siguiente = ORDEN[ORDEN.indexOf(actual) + 1]
        // El desarrollador mueve su trabajo; asignar y confirmar «Terminado» le toca a la coordinadora.
        const quien = siguiente === 'EN_DESARROLLO' || siguiente === 'CALIDAD' ? d.resp[0] : 'coord'
        await api(quien, 'POST', `/api/rqs/${id}/transicion`, { estadoDestinoId: ESTADO_ID[siguiente] })
        actual = siguiente
      }
    })
  }
  const [rqReporte, , rqAviso, rqFotos, rqOffline, rqExcel, , , , rqFiltro] = rq

  // ------------------------------------------------------------------ especificaciones (editor de documentos)
  const especificar = (id: number | undefined, quien: string, contenido: object) =>
    paso('especificación ' + id, async () => {
      if (!id) return
      const v = (await api<{ contenidoVersion: number | null }>(quien, 'GET', `/api/rqs/${id}`)).contenidoVersion
      await api(quien, 'PUT', `/api/rqs/${id}/contenido`, { contenido, version: v ?? 0 })
    })
  await especificar(rqOffline, 'dev', doc(
    titulo('Qué se pide'),
    parrafo('Los vendedores pierden pedidos cuando entran a zonas sin señal. La app debe guardar el pedido en el teléfono y enviarlo sola cuando vuelva la conexión.'),
    titulo('Criterios de aceptación'),
    lista('El pedido se guarda aunque no haya internet.', 'Se envía solo al recuperar la señal, sin duplicarse.', 'El panel web muestra cuántos pedidos faltan por sincronizar.'),
  ))
  await especificar(rqReporte, 'dev', doc(
    titulo('Resumen'),
    parrafo('Gráfico de ventas por zona y por semana en el panel web, con filtro por vendedor y exportación a CSV.'),
  ))

  // ------------------------------------------------------------------ fases, checklist y comentarios
  await paso('fases', async () => {
    if (!rqOffline) return
    const f1 = await api<{ id: number }>('dev', 'POST', `/api/rqs/${rqOffline}/fases`, { titulo: 'App móvil: guardar pedidos sin señal', herramientaId: MOVIL })
    const f2 = await api<{ id: number }>('dev', 'POST', `/api/rqs/${rqOffline}/fases`, { titulo: 'Panel web: pedidos pendientes de sincronizar', herramientaId: WEB })
    await api('coord', 'PUT', `/api/rqs/${rqOffline}/fases/${f1.id}/asignacion`, { responsableId: ids.dev, fechaInicio: dia(-5), fechaFin: dia(4) })
    await api('coord', 'PUT', `/api/rqs/${rqOffline}/fases/${f2.id}/asignacion`, { responsableId: ids.mateo, fechaInicio: dia(2), fechaFin: dia(9) })
    await api('dev', 'POST', `/api/rqs/${rqOffline}/fases/${f1.id}/estado`, { estado: 'EN_DESARROLLO' })
  })
  await paso('checklist', async () => {
    if (!rqOffline) return
    const puntos: [string, string, boolean][] = [
      ['Guardar los pedidos en SQLite dentro del teléfono', 'dev', true],
      ['Cola de envío con reintentos', 'dev', false],
      ['Evitar pedidos duplicados al reenviar', 'dev', false],
      ['Contador de pendientes en el panel', 'mateo', false],
    ]
    for (const [texto, quien, hecho] of puntos) {
      const p = await api<{ id: number }>('dev', 'POST', `/api/rqs/${rqOffline}/checklist`, { texto, responsableId: ids[quien] })
      if (hecho) await api('dev', 'PUT', `/api/checklist/${p.id}`, { hecho: true })
    }
  })
  const comentar = (id: number | undefined, quien: string, texto: string) =>
    paso('comentario', async () => { if (id) await api(quien, 'POST', `/api/rqs/${id}/comentarios`, { texto }) })
  await comentar(rqAviso, 'qa', 'Probado en Android 13 y 14: el aviso llega bien. Falta revisarlo en iPhone.')
  await comentar(rqFotos, 'qa', 'Con 3G ahora tarda unos 4 segundos por foto; antes eran 20.')
  await comentar(rqExcel, 'coord', 'Mateo, ya pasó la fecha. ¿Qué falta para terminarlo?')
  await comentar(rqExcel, 'mateo', 'Con 20 000 filas tardaba demasiado; lo estoy cambiando para que se descargue por partes. Mañana queda.')
  await comentar(rqFiltro, 'comercial', 'El cliente lo necesita para la auditoría de fin de mes.')
  await comentar(rqOffline, 'mateo', 'Empiezo la parte del panel cuando Diego deje lista la cola de envío.')

  // ------------------------------------------------------------------ soportes (interrupciones no planificadas)
  await paso('soportes', async () => {
    await api('mateo', 'POST', '/api/soportes', { titulo: 'Ayuda para importar clientes desde Excel', clienteId: clientes[3], herramientaId: WEB, terminado: true, minutos: 45 })
    await api('lucia', 'POST', '/api/soportes', { titulo: 'Recuperar el acceso de un supervisor', clienteId: clientes[1], herramientaId: WEB, terminado: true, minutos: 25 })
    await api('dev', 'POST', '/api/soportes', { titulo: 'Un vendedor no ve su ruta del día', clienteId: clientes[0], herramientaId: MOVIL, terminado: true, minutos: 20 })
    await api('dev', 'POST', '/api/soportes', { titulo: 'La app de un vendedor no sincroniza', clienteId: clientes[2], herramientaId: MOVIL, nota: 'Lo reportó el supervisor por WhatsApp' })
  })

  // ------------------------------------------------------------------ documentos del equipo
  await paso('páginas', async () => {
    await api('coord', 'POST', '/api/paginas', {
      titulo: 'Cómo pedimos un requerimiento', ambito: 'COMPARTIDA',
      contenido: doc(
        parrafo('Antes de crear un RQ, revisa que no exista uno parecido en la tabla.'),
        lista('Título corto que diga qué se quiere lograr.', 'Cliente y herramienta afectada.', 'En la especificación: el problema, quién lo sufre y cómo sabremos que quedó bien.'),
      ),
    })
    await api('coord', 'POST', '/api/paginas', {
      titulo: 'Antes de pasar a Calidad', ambito: 'COMPARTIDA',
      contenido: doc(lista('Probado en un teléfono real.', 'Checklist del RQ completo.', 'Comentario con lo que cambió y cómo probarlo.')),
    })
    await api('dev', 'POST', '/api/paginas', { titulo: 'Mis pendientes', ambito: 'PRIVADA', contenido: doc(parrafo('Revisar la cola de envío con Mateo el jueves.')) })
  })
}
