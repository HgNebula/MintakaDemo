import { useRef, useState } from 'react'
import { descargar } from '../api/cliente'
import { useAdjuntos, useEliminarAdjunto, useSubirAdjunto } from '../api/hooks'
import { useAuth } from '../auth/AuthContext'
import { fechaHora, tamanoLegible } from '../ui/formato'
import { mensajeDeError, toast } from '../ui/toast'

export function AdjuntosTab({ rqId, puedeSubir }: { rqId: number; puedeSubir: boolean }) {
  const { usuario, puede } = useAuth()
  const { data: adjuntos = [], isLoading } = useAdjuntos(rqId)
  const subir = useSubirAdjunto(rqId)
  const eliminar = useEliminarAdjunto(rqId)
  const entrada = useRef<HTMLInputElement>(null)
  const [arrastrando, setArrastrando] = useState(false)

  async function subirArchivos(archivos: FileList | File[]) {
    for (const f of Array.from(archivos)) {
      try {
        await subir.mutateAsync(f)
        toast.ok(`${f.name} adjuntado`)
      } catch (e) {
        toast.error(`${f.name}: ${mensajeDeError(e)}`)
      }
    }
  }

  return (
    <div>
      {!puedeSubir && (
        <p className="mb-4 rounded-xl border border-dashed border-borde px-4 py-3 text-center text-sm text-suave">
          Los archivos los adjuntan el coordinador y los desarrolladores asignados. Si necesitas explicar algo del RQ, documéntalo en la plataforma: pestañas Detalle (Especificación) y Notas.
        </p>
      )}
      <div
        hidden={!puedeSubir}
        className={`mb-4 flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-8 text-center transition-colors ${
          arrastrando ? 'border-primario bg-primario/10' : 'border-borde'
        }`}
        onDragOver={(e) => {
          e.preventDefault()
          setArrastrando(true)
        }}
        onDragLeave={() => setArrastrando(false)}
        onDrop={(e) => {
          e.preventDefault()
          setArrastrando(false)
          void subirArchivos(e.dataTransfer.files)
        }}
      >
        <p className="text-suave">Arrastra documentos aquí (.docx, .pdf, .xlsx, imágenes…)</p>
        <button className="btn mt-3" disabled={subir.isPending} onClick={() => entrada.current?.click()}>
          {subir.isPending ? 'Subiendo…' : 'Seleccionar archivos'}
        </button>
        <input ref={entrada} type="file" multiple hidden onChange={(e) => e.target.files && void subirArchivos(e.target.files)} />
      </div>

      {isLoading && <p className="text-suave">Cargando…</p>}
      <ul className="divide-y divide-borde">
        {adjuntos.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
            <div className="min-w-0">
              <button
                className="block max-w-full truncate text-left font-medium text-secundario hover:underline"
                onClick={() => void descargar(`/api/adjuntos/${a.id}/descargar`, a.nombre).catch((e) => toast.error(mensajeDeError(e)))}
              >
                {a.nombre}
              </button>
              <p className="text-xs text-suave">
                {tamanoLegible(a.tamanoBytes)} · {fechaHora(a.creadoEn)}
              </p>
            </div>
            {(puede('ADMIN', 'COORDINADOR') || a.subidoPor === usuario?.id) && (
              <button
                className="btn btn-peligro"
                onClick={() => {
                  if (window.confirm(`¿Eliminar "${a.nombre}"?`)) {
                    eliminar.mutate(a.id, { onError: (e) => toast.error(mensajeDeError(e)) })
                  }
                }}
              >
                Eliminar
              </button>
            )}
          </li>
        ))}
        {!isLoading && adjuntos.length === 0 && <li className="py-6 text-center text-suave">Sin adjuntos todavía.</li>}
      </ul>
    </div>
  )
}
