import { urlApi } from '../ui/rutas'

const CLAVE_TOKEN = 'gestorrq.token'

export class ApiError extends Error {
  status: number
  codigo: string
  campos?: Record<string, string>

  constructor(status: number, codigo: string, mensaje: string, campos?: Record<string, string>) {
    super(mensaje)
    this.status = status
    this.codigo = codigo
    this.campos = campos
  }
}

export function obtenerToken(): string | null {
  try {
    return localStorage.getItem(CLAVE_TOKEN)
  } catch {
    return null
  }
}

export function guardarToken(token: string | null) {
  try {
    if (token) localStorage.setItem(CLAVE_TOKEN, token)
    else localStorage.removeItem(CLAVE_TOKEN)
  } catch {
    /* almacenamiento bloqueado: la sesión vive solo en memoria de la pestaña */
  }
}

type Opciones = { method?: string; body?: unknown; form?: FormData }

async function peticion(ruta: string, opc: Opciones = {}): Promise<Response> {
  const headers: Record<string, string> = {}
  const token = obtenerToken()
  if (token) {
    headers.Authorization = `Bearer ${token}`
    headers['X-Authorization'] = `Bearer ${token}` // respaldo por si el servidor web no entrega "Authorization" a PHP
  }
  let body: BodyInit | undefined
  if (opc.form) {
    body = opc.form
  } else if (opc.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opc.body)
  }
  const resp = await fetch(urlApi(ruta), { method: opc.method ?? (body ? 'POST' : 'GET'), headers, body })
  if (!resp.ok) {
    let datos: { codigo?: string; mensaje?: string; campos?: Record<string, string> } = {}
    try {
      datos = await resp.json()
    } catch {
      /* respuesta sin cuerpo JSON */
    }
    if (resp.status === 401) window.dispatchEvent(new Event('gestorrq:sesion-expirada'))
    throw new ApiError(resp.status, datos.codigo ?? 'ERROR', datos.mensaje ?? `Error ${resp.status}`, datos.campos)
  }
  return resp
}

export async function api<T>(ruta: string, opc: Opciones = {}): Promise<T> {
  const resp = await peticion(ruta, opc)
  if (resp.status === 204) return undefined as T
  return (await resp.json()) as T
}

/** Descarga autenticada de un binario (el <a href> no puede enviar el Bearer). */
export async function descargar(ruta: string, nombre: string) {
  const resp = await peticion(ruta)
  const blob = await resp.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  a.click()
  URL.revokeObjectURL(url)
}

export function aQuery(params: Record<string, unknown>): string {
  const q = new URLSearchParams()
  for (const [clave, valor] of Object.entries(params)) {
    if (valor === undefined || valor === null || valor === '') continue
    if (Array.isArray(valor)) valor.forEach((v) => q.append(clave, String(v)))
    else q.append(clave, String(valor))
  }
  const s = q.toString()
  return s ? `?${s}` : ''
}
