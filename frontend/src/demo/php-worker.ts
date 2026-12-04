/// <reference lib="webworker" />
/**
 * Web Worker de la DEMO EN VIVO: aquí corre la API PHP REAL de MintakaRQ (php/api, sin reescribir) sobre PHP 8.3 compilado
 * a WebAssembly (php-wasm, el mismo motor de WordPress Playground).
 *
 *  - PHP tiene su propio sistema de archivos en memoria. Al arrancar se copian ahí los .php de la API y una configuración
 *    de demo (config.local.php) que cambia MySQL por SQLite (DB_DRIVER=sqlite, ver php/api/src/DialectoSqlite.php).
 *  - La carpeta /datos (la base SQLite y los adjuntos) se guarda en IndexedDB después de cada cambio y se restaura al
 *    volver: los datos sobreviven a una recarga, pero nunca salen del navegador.
 *  - Corre en un worker (otro hilo) para que la pantalla no se congele mientras PHP trabaja.
 */
import { PHP, PHPRequestHandler } from '@php-wasm/universal'
import { loadWebRuntime } from '@php-wasm/web'
import esquema from '../../../php/demo/esquema-sqlite.sql?raw'
import { sembrar } from './sembrar'

declare const self: DedicatedWorkerGlobalScope

/** Sube este número si cambian el esquema o los datos de ejemplo: los visitantes empezarán con la base nueva. */
const VERSION_DATOS = 1
const IDB = 'mintakarq-demo'

// Solo los archivos de la API (nunca config.local.php, que en un equipo de desarrollo puede tener claves reales).
const fuentes = import.meta.glob(['../../../php/api/index.php', '../../../php/api/src/*.php'], {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>

export type Peticion = { url: string; method: string; headers: Record<string, string>; body?: Uint8Array }
export type Respuesta = { status: number; headers: Record<string, string>; body: Uint8Array }

let php: PHP
let handler: PHPRequestHandler
let cola: Promise<unknown> = Promise.resolve()
let guardado: ReturnType<typeof setTimeout> | undefined

const avisar = (texto: string) => self.postMessage({ tipo: 'progreso', texto })

// ------------------------------------------------------------------------------------------------ IndexedDB

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(IDB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('estado')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => mal(r.error)
  })
}

async function leerGuardado(): Promise<{ version: number; archivos: Record<string, Uint8Array> } | undefined> {
  const db = await abrir()
  try {
    return await new Promise((ok, mal) => {
      const r = db.transaction('estado').objectStore('estado').get('datos')
      r.onsuccess = () => ok(r.result)
      r.onerror = () => mal(r.error)
    })
  } finally {
    db.close()
  }
}

async function escribirGuardado(valor: unknown) {
  const db = await abrir()
  try {
    await new Promise<void>((ok, mal) => {
      const t = db.transaction('estado', 'readwrite')
      t.objectStore('estado').put(valor, 'datos')
      t.oncomplete = () => ok()
      t.onerror = () => mal(t.error)
    })
  } finally {
    db.close()
  }
}

/** Copia /datos (base + adjuntos) del sistema de archivos de PHP a IndexedDB. */
function guardar() {
  const archivos: Record<string, Uint8Array> = {}
  const recorrer = (dir: string) => {
    for (const nombre of php.listFiles(dir)) {
      const ruta = `${dir}/${nombre}`
      if (php.isDir(ruta)) recorrer(ruta)
      else archivos[ruta] = php.readFileAsBuffer(ruta)
    }
  }
  recorrer('/datos')
  return escribirGuardado({ version: VERSION_DATOS, archivos })
}

/** Guarda poco después del último cambio (varias peticiones seguidas = una sola escritura). */
function programarGuardado() {
  clearTimeout(guardado)
  guardado = setTimeout(() => void (cola = cola.then(guardar).catch((e) => console.error('[demo] no se pudo guardar', e))), 400)
}

// ------------------------------------------------------------------------------------------------ arranque

function crearDirs(ruta: string) {
  let actual = ''
  for (const parte of ruta.split('/').filter(Boolean)) {
    actual += '/' + parte
    if (!php.fileExists(actual)) php.mkdir(actual)
  }
}

async function iniciar() {
  avisar('Descargando PHP 8.3 compilado a WebAssembly…')
  php = new PHP(await loadWebRuntime('8.3', { emscriptenOptions: { processId: 1 } } as Parameters<typeof loadWebRuntime>[1]))

  avisar('Copiando la API PHP al sistema de archivos virtual…')
  for (const [ruta, codigo] of Object.entries(fuentes)) {
    const destino = '/app/api/' + ruta.split('/php/api/')[1]
    crearDirs(destino.slice(0, destino.lastIndexOf('/')))
    php.writeFile(destino, codigo)
  }
  crearDirs('/datos/storage')

  const previo = await leerGuardado()
  const restaurar = previo?.version === VERSION_DATOS
  if (restaurar) {
    for (const [ruta, bytes] of Object.entries(previo.archivos)) {
      crearDirs(ruta.slice(0, ruta.lastIndexOf('/')))
      php.writeFile(ruta, bytes)
    }
  } else {
    // Secreto para firmar las sesiones: aleatorio por navegador.
    const azar = crypto.getRandomValues(new Uint8Array(32))
    php.writeFile('/datos/jwt.txt', Array.from(azar, (b) => b.toString(16).padStart(2, '0')).join(''))
  }

  php.writeFile('/app/api/config.local.php', `<?php return [
    'DB_DRIVER' => 'sqlite',
    'DB_PATH' => '/datos/gestor_rq.sqlite',
    'DEV_LOGIN' => 'true',
    'DEV_CORREOS' => 'admin@dev.local,coord@dev.local,analista@dev.local,dev@dev.local,qa@dev.local,comercial@dev.local',
    'LOGIN_TRADICIONAL' => 'false',
    'JWT_SECRET' => trim(file_get_contents('/datos/jwt.txt')),
    'STORAGE_TIPO' => 'local',
    'STORAGE_ROOT' => '/datos/storage',
    'TIMEZONE' => 'America/Guayaquil',
  ];`)

  handler = new PHPRequestHandler({ phpFactory: async () => php, documentRoot: '/app', absoluteUrl: 'http://demo.local' })

  if (!restaurar) {
    avisar('Creando la base SQLite y los datos de ejemplo…')
    php.writeFile('/tmp/esquema.sql', esquema)
    const r = await php.run({ code: `<?php
      $pdo = new PDO('sqlite:/datos/gestor_rq.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
      $pdo->exec(file_get_contents('/tmp/esquema.sql'));
      // Los usuarios iniciales (el resto lo crea el administrador por la API, en sembrar.ts)
      foreach ([['admin@dev.local', 'Andrea Admin', 'ADMIN'], ['analista@dev.local', 'Ana Analista', 'ANALISTA'],
                ['dev@dev.local', 'Diego Desarrollador', 'DESARROLLADOR'], ['qa@dev.local', 'Quino QA', 'QA']] as $u) {
        $pdo->prepare('INSERT INTO usuarios (correo, nombre) VALUES (?, ?)')->execute([$u[0], $u[1]]);
        $pdo->prepare('INSERT INTO usuario_roles (usuario_id, rol_id) SELECT ?, id FROM roles WHERE codigo = ?')
            ->execute([$pdo->lastInsertId(), $u[2]]);
      }` })
    if (r.errors) throw new Error(r.errors)
    await sembrar(atender)
    await guardar()
  }
  avisar('Listo')
}

// ------------------------------------------------------------------------------------------------ peticiones

/** Atiende una petición HTTP con la API PHP. Se atienden de a una, en orden (como un servidor con un solo proceso). */
function atender(p: Peticion): Promise<Respuesta> {
  const tarea = cola.then(async () => {
    const r = await handler.request({ url: p.url, method: p.method as 'GET', headers: p.headers, body: p.body })
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(r.headers)) headers[k] = v.join(', ')
    if (p.method !== 'GET' && !p.url.includes('%2Fapi%2Fpresencia')) programarGuardado()
    return { status: r.httpStatusCode, headers, body: r.bytes.slice() }
  })
  cola = tarea.catch(() => undefined)
  return tarea
}

const listo = iniciar()
listo.then(
  () => self.postMessage({ tipo: 'listo' }),
  (e) => self.postMessage({ tipo: 'error', texto: String(e?.message ?? e) }),
)

self.onmessage = async (e: MessageEvent) => {
  if (e.data?.tipo === 'borrar') {
    clearTimeout(guardado)
    await cola
    indexedDB.deleteDatabase(IDB)
    self.postMessage({ tipo: 'borrado' })
    return
  }
  const puerto = e.ports[0]
  if (!puerto) return
  try {
    await listo
    const r = await atender(e.data as Peticion)
    puerto.postMessage(r, [r.body.buffer])
  } catch (err) {
    console.error('[demo]', err)
    const cuerpo = new TextEncoder().encode(JSON.stringify({ codigo: 'ERROR_DEMO', mensaje: 'La demo no pudo atender la petición' }))
    puerto.postMessage({ status: 500, headers: { 'content-type': 'application/json' }, body: cuerpo }, [cuerpo.buffer])
  }
}
