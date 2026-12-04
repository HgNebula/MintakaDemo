// ORI en la demo de MintakaRQ: ofrece un tutorial de la app y después responde preguntas frecuentes.
// La mascota viene del proyecto ori-guia (copiada en ./ori con `npm run copiar`); aquí solo va el guion.
// Los pasos encuentran los elementos por su texto o etiqueta accesible, así no hubo que tocar las pantallas.
import { crearOri, buscaElemento, type Paso, type EntradaFaq } from './ori/ori-guia'

const $ = (s: string) => document.querySelector(s)
const enLogin = () => location.hash.startsWith('#/login')
// sube desde un elemento hasta el primer contenedor con al menos ese ancho (para resaltar una barra o tarjeta completa)
function subir(el: Element | null, anchoMin: number): Element | null {
  let e = el
  while (e && e.parentElement && e.getBoundingClientRect().width < anchoMin) e = e.parentElement
  return e
}
const panel = () => $('button[aria-label="Cerrar panel"]')?.closest('aside') ?? null
const rqEjemplo = () => buscaElemento({ texto: 'RQEC0000005', en: 'button' }) ?? buscaElemento({ texto: /^RQEC\d{7}$/, en: 'button' })
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function abrePanel() {
  if (panel()) return
  if (!rqEjemplo()) { (buscaElemento({ texto: 'Tabla', en: 'button' }) as HTMLElement | null)?.click(); await espera(400) }
  ;(rqEjemplo() as HTMLElement | null)?.click()
  await espera(600)
}
function cierraPanel() { ($('button[aria-label="Cerrar panel"]') as HTMLElement | null)?.click() }
const visible = (s: string) => () => !!buscaElemento(s)

const tutorial: Paso[] = [
  /* 0 */ {
    texto: 'Primero hay que entrar. En la versión real se entra con **Microsoft 365** o con usuario y contraseña; aquí cada botón es un usuario de prueba con un **rol** distinto. Para verlo todo, entra como **admin**.',
    elemento: { texto: /admin@dev\.local/, en: 'button' },
    cuando: enLogin,
    esperar: { hasta: () => !enLogin(), pista: 'Haz clic en «admin@dev.local».', hazlo: (el) => (el as HTMLElement | null)?.click(), hazloTexto: 'Entra como admin por mí' },
  },
  /* 1 */ { ruta: '#/', antes: cierraPanel, elemento: 'main h1', texto: 'Esta es la pantalla principal: todos los **requerimientos (RQ)** del equipo en un solo lugar, en vez de una hoja de cálculo. Un RQ es un pedido de un cliente: un arreglo, una función nueva, un cambio…' },
  /* 2 */ { elemento: () => buscaElemento({ texto: 'Tabla', en: 'button' })?.parentElement ?? null, texto: 'Los mismos datos se ven de **cuatro formas**: tabla, Kanban, calendario y cronograma. En el cronograma, mover una barra cambia las fechas del RQ.' },
  /* 3 */ { elemento: () => subir(buscaElemento({ texto: 'Ver y resolver', en: 'a' }), 600), cuando: () => !!buscaElemento({ texto: 'Ver y resolver', en: 'a' }), texto: 'Este aviso junta lo que **necesita atención**: RQs sin asignar, fases sin responsable o trabajos por confirmar como terminados.' },
  /* 4 */ { elemento: () => subir($('input[aria-label="Buscar"]'), 700), texto: 'Aquí buscas por código o título y filtras por cliente, herramienta o estado.' },
  /* 5 */ { antes: async () => { cierraPanel(); (buscaElemento({ texto: 'Tabla', en: 'button' }) as HTMLElement | null)?.click(); await espera(400) }, elemento: rqEjemplo, clic: true, texto: 'Cada fila es un RQ con su código. Haz clic en **RQEC0000005** para abrir su detalle.', pista: 'Haz clic en el código resaltado.' },
  /* 6 */ { antes: abrePanel, elemento: panel, texto: 'Este es el **detalle del RQ**: estado, responsables y fechas, con pestañas de notas, comentarios, adjuntos e historial de cambios.' },
  /* 7 */ { antes: abrePanel, elemento: { texto: /Dividir en fases/, en: 'button' }, texto: 'Un RQ grande se **divide en fases**. Cada fase tiene su responsable, fechas y estado propio, y un código derivado (por ejemplo, RQEC0000005-F1).' },
  /* 8 */ { antes: abrePanel, elemento: () => subir($('input[placeholder="Agregar ítem…"]'), 360), texto: 'Más abajo están el **checklist**, con un responsable por punto, y la **especificación**: un editor de documentos con títulos, listas, tablas e imágenes.' },
  /* 9 */ {
    antes: abrePanel,
    elemento: () => [...(panel()?.querySelectorAll('button') ?? [])].find((b) => /^(Pendiente|Asignado|En desarrollo|En Calidad|Terminado)$/.test(b.textContent?.trim() ?? '')) ?? null,
    texto: 'El **estado** se cambia aquí. La regla clave del sistema: **cada rol solo puede hacer ciertas transiciones** (Pendiente → Asignado → En desarrollo → En Calidad → Terminado). Lo valida el servidor, no solo la pantalla.',
  },
  /* 10 */ { antes: cierraPanel, elemento: { texto: 'Kanban', en: 'button' }, clic: true, texto: 'Ahora haz clic en **Kanban**.', pista: 'Haz clic en «Kanban».' },
  /* 11 */ {
    antes: async () => { if (!buscaElemento({ texto: /Añadir tarjeta/, en: 'button' })) { (buscaElemento({ texto: 'Kanban', en: 'button' }) as HTMLElement | null)?.click(); await espera(500) } },
    elemento: () => subir(buscaElemento({ texto: /Añadir tarjeta/, en: 'button' }), 300),
    texto: 'En el **Kanban** cada columna es un estado. **Arrastra** una tarjeta a otra columna para cambiar su estado, si tu rol lo permite. Si hay más personas conectadas, ves sus cursores en vivo.',
  },
  /* 12 */ { elemento: { texto: '+ Nuevo RQ', en: 'button' }, texto: 'Con **+ Nuevo RQ** se crea un requerimiento: título, cliente, herramientas y especificación. El código se asigna solo.' },
  /* 13 */ { elemento: 'a[href="#/mi-trabajo"]', cuando: visible('a[href="#/mi-trabajo"]'), texto: '**Mi trabajo** muestra lo que tienes asignado, empezando por lo más urgente. Es la pantalla de inicio de los desarrolladores.' },
  /* 14 */ { elemento: 'a[href="#/atencion"]', cuando: visible('a[href="#/atencion"]'), texto: '**Por atender** es la bandeja del coordinador: todo lo que espera una decisión suya.' },
  /* 15 */ { elemento: 'a[href="#/indicadores"]', cuando: visible('a[href="#/indicadores"]'), texto: '**Indicadores**: RQs por estado, vencidos y la carga de trabajo de cada persona.' },
  /* 16 */ { elemento: 'a[href="#/documentos"]', texto: '**Documentos**: páginas de documentación del equipo, con el mismo editor de la especificación.' },
  /* 17 */ { elemento: 'a[href="#/admin"]', cuando: visible('a[href="#/admin"]'), texto: '**Administración**: usuarios, roles, clientes y herramientas. Solo la ven el admin y el coordinador.' },
  /* 18 */ { elemento: 'button[aria-label^="Notificaciones"]', texto: 'La campana muestra tus **notificaciones**: asignaciones, comentarios y cambios de estado.' },
  /* 19 */ { elemento: '.demo-etiqueta > button', texto: 'Un último secreto: **no hay servidor**. La API PHP real del proyecto corre dentro de tu navegador, con PHP compilado a **WebAssembly** y una base SQLite. Desde aquí puedes **restablecer la demo** o ver el código.' },
]

const faq: EntradaFaq[] = [
  { preguntas: ['¿Qué es MintakaRQ?', '¿Para qué sirve?', '¿Qué es esto?'], claves: ['sistema', 'mintaka'], paso: 1,
    respuesta: 'Es una plataforma web para gestionar los **requerimientos** de un equipo de desarrollo: quién pidió qué, quién lo hace, en qué estado está y para cuándo. Reemplaza la hoja de cálculo compartida.' },
  { preguntas: ['¿Con qué tecnologías está hecho?', '¿Qué stack usa?'], claves: ['stack', 'react', 'spring', 'java', 'mysql', 'typescript', 'tailwind'],
    respuesta: 'Frontend en **React + TypeScript** con Tailwind. La API tiene **dos versiones equivalentes**: **Spring Boot** (Java 17) y **PHP**, sobre la misma base **MySQL**. Los adjuntos pueden ir a **Azure Blob Storage**.' },
  { preguntas: ['¿Cómo funciona sin servidor?', '¿Dónde está el backend de la demo?', '¿Usa WebAssembly?'], claves: ['webassembly', 'servidor', 'php', 'backend', 'sqlite', 'demo'], paso: 19,
    respuesta: 'La API **PHP real** corre dentro de tu navegador: PHP 8.3 compilado a **WebAssembly** (php-wasm) y **SQLite** en lugar de MySQL. Un service worker atrapa las llamadas a /api y se las pasa a PHP. Con esa combinación, la suite del proyecto pasa sus **529 comprobaciones**.' },
  { preguntas: ['¿Dónde se guardan mis cambios?', '¿Cómo reinicio la demo?', 'Borrar los datos'], claves: ['base', 'restablecer', 'reiniciar', 'borrar', 'indexeddb'], paso: 19,
    respuesta: 'Solo en **tu navegador** (en IndexedDB): nada sale de tu equipo. Para empezar de cero, toca la etiqueta **DEMO** abajo a la derecha y elige **Restablecer demo**.' },
  { preguntas: ['¿Qué hace cada rol?', '¿Qué usuarios hay?', '¿Con quién entro?'], claves: ['rol', 'admin', 'coordinador', 'analista', 'desarrollador', 'qa', 'comercial'], paso: 0,
    respuesta: 'Hay seis roles: **admin**, **coordinador** (asigna y prioriza), **analista** y **comercial** (piden RQs), **desarrollador** (los trabaja) y **QA** (los prueba). Cada uno ve y puede hacer cosas distintas. Prueba entrar como coordinador para asignar y luego como desarrollador para moverlos.' },
  { preguntas: ['¿Cómo funciona el flujo de estados?', '¿Quién puede cambiar el estado?'], claves: ['estado', 'flujo', 'transicion', 'pendiente', 'terminado', 'calidad'], paso: 9,
    respuesta: 'Pendiente → Asignado → En desarrollo → En Calidad → Terminado. **Cada rol solo puede hacer las transiciones que le tocan**, y lo valida la API: aunque alguien manipule la pantalla, el servidor lo rechaza.' },
  { preguntas: ['¿Cómo creo un requerimiento?', 'Crear un RQ nuevo'], claves: ['crear', 'nuevo', 'agregar'], paso: 12,
    respuesta: 'Con el botón **+ Nuevo RQ**, arriba a la derecha de Requerimientos: título, cliente, herramientas y especificación. El código (RQEC…) se asigna solo.' },
  { preguntas: ['¿Cómo funciona el Kanban?', 'Arrastrar tarjetas'], claves: ['kanban', 'arrastrar', 'tarjeta', 'columna', 'trello'], paso: 11,
    respuesta: 'Cada columna es un estado. **Arrastras** una tarjeta a otra columna para cambiar su estado, siempre que tu rol tenga permiso para esa transición.' },
  { preguntas: ['¿Qué vistas tiene?', '¿Para qué sirve el cronograma?', 'Calendario'], claves: ['vista', 'cronograma', 'calendario', 'tabla', 'gantt', 'fecha'], paso: 2,
    respuesta: 'Cuatro vistas de los mismos datos: **tabla**, **Kanban**, **calendario** y **cronograma** por responsable. En el cronograma, mover una barra reprograma las fechas.' },
  { preguntas: ['¿Qué son las fases?', 'Dividir un RQ'], claves: ['fase', 'fases', 'dividir', 'partes'], paso: 7,
    respuesta: 'Un RQ grande se divide en **fases**, cada una con responsable, fechas y estado propios, y un código derivado como RQEC0000123-F1.' },
  { preguntas: ['¿Puedo adjuntar archivos?', '¿Tiene checklist y comentarios?', 'Especificación'], claves: ['adjunto', 'archivo', 'checklist', 'comentario', 'especificacion', 'editor', 'notas'], paso: 8,
    respuesta: 'Sí. Cada RQ tiene **especificación** y notas con un editor de documentos, **checklist** con responsables, **comentarios** y **adjuntos** (hasta 8 MB, en disco o en Azure Blob Storage).' },
  { preguntas: ['¿Qué muestran los indicadores?', 'KPIs'], claves: ['indicador', 'kpi', 'metrica', 'carga', 'vencido', 'reporte'], paso: 15,
    respuesta: '**Indicadores**: RQs por estado, vencidos, carga de trabajo por persona y alertas de atención.' },
  { preguntas: ['¿Qué es «Por atender»?', 'El aviso de atención'], claves: ['atender', 'atencion', 'aviso', 'pendientes', 'resolver'], paso: 14,
    respuesta: 'Es la bandeja del coordinador: RQs sin asignar, fases sin responsable y trabajos que esperan confirmación como terminados.' },
  { preguntas: ['¿Cómo se inicia sesión?', '¿Funciona con Microsoft?'], claves: ['login', 'sesion', 'microsoft', 'entra', 'office', 'contraseña', 'jwt'],
    respuesta: 'En la versión real, con **Microsoft 365** (Entra ID: el token se valida con las claves públicas de Microsoft) o con usuario y contraseña. En esta demo hay usuarios de prueba, uno por rol.' },
  { preguntas: ['¿Se puede importar desde Excel?', 'Importar Smartsheet'], claves: ['importar', 'excel', 'csv', 'smartsheet', 'hoja'],
    respuesta: 'Sí: importa una hoja exportada de **Smartsheet** (Excel o CSV) conservando código, estado, fechas y responsables.' },
  { preguntas: ['¿Qué es la presencia en vivo?', '¿Veo a otras personas conectadas?'], claves: ['presencia', 'vivo', 'conectado', 'cursor', 'tiempo'],
    respuesta: 'Muestra quién está conectado y, en el Kanban, dónde tiene el cursor cada persona. En la demo estás tú solo, así que no se nota mucho.' },
  { preguntas: ['¿Dónde está el código?', '¿Es de código abierto?'], claves: ['github', 'pruebas', 'tests'],
    respuesta: 'En GitHub: **github.com/HgNebula/MintakaDemo**. También lo abres desde la etiqueta **DEMO** → «Ver código».' },
  { preguntas: ['¿Quién lo hizo?', '¿Es un proyecto real?'], claves: ['autor', 'darlan', 'quien', 'real'],
    respuesta: 'Lo desarrolló **Darlan Garcés**. Esta es una versión de demostración: los datos, correos y usuarios son inventados.' },
  { preguntas: ['¿Tiene modo oscuro?'], claves: ['oscuro', 'tema', 'noche', 'dark'],
    respuesta: 'Sí: el botón de la luna, abajo a la izquierda, junto a «Cerrar sesión».' },
  { preguntas: ['¿Cómo funcionan las notificaciones?'], claves: ['notificacion', 'campana', 'aviso', 'alerta'], paso: 18,
    respuesta: 'La campana, arriba en el menú, junta tus asignaciones, comentarios y cambios de estado.' },
  { preguntas: ['¿Quién eres?', '¿Eres una inteligencia artificial?', '¿Qué es ORI?'], claves: ['ori', 'eres', 'bot', 'ia', 'inteligencia', 'chatgpt'],
    respuesta: '¡Soy **ORI**, la versión en dibujo de Darlan! No soy una inteligencia artificial: busco tu pregunta en una lista de preguntas frecuentes, y todo corre en tu navegador.' },
]

export function iniciarOri() {
  crearOri({
    proyecto: 'MintakaRQ',
    clave: 'mintakarq',
    lado: 'der',
    abajo: 46, // sobre la etiqueta DEMO
    retraso: 900,
    pregunta: '¿Quieres que te muestre cómo funciona **MintakaRQ**? Es un recorrido corto por la app.',
    fuente: '/pueblo/pixelify.woff2', // la fuente del portafolio (si no existe, usa la del sistema)
    tutorial,
    faq,
    sugerencias: ['¿Qué es MintakaRQ?', '¿Cómo funciona sin servidor?', '¿Qué hace cada rol?', '¿Con qué tecnologías está hecho?'],
  })
}
