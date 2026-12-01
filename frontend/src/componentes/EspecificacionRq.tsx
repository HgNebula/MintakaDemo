import { useRef } from 'react'
import { api } from '../api/cliente'
import type { RqDetalle } from '../api/tipos'
import { mensajeDeError, toast } from '../ui/toast'
import { EditorRico } from './EditorRico'

/** Documento principal del RQ ("Especificación"): guarda en /contenido con control de versión. */
export function EspecificacionRq({ rqId, contenido, version, editable }: { rqId: number; contenido: Record<string, unknown> | null; version: number | null; editable: boolean }) {
  const v = useRef(version)
  return (
    <EditorRico
      contenidoInicial={contenido}
      editable={editable}
      placeholder='Escribe la especificación técnica del requerimiento… o presiona "/" para ver los bloques'
      subirImagen={async (archivo) => {
        const form = new FormData()
        form.append('archivo', archivo)
        try {
          return (await api<{ url: string }>(`/api/rqs/${rqId}/imagenes`, { form })).url
        } catch (e) {
          toast.error(mensajeDeError(e))
          return null
        }
      }}
      guardar={async (json) => {
        const r = await api<RqDetalle>(`/api/rqs/${rqId}/contenido`, { method: 'PUT', body: { contenido: json, version: v.current } })
        v.current = r.contenidoVersion
      }}
    />
  )
}
