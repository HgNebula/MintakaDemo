import { useEffect, useRef, useState } from 'react'
import type { RqResumen } from '../api/tipos'
import { subirImagenSuelta, usePortada } from '../api/hooksExtra'
import { IcImagen } from '../ui/Iconos'
import { COLORES_PORTADA } from '../ui/fondo'
import { urlApi } from '../ui/rutas'
import { mensajeDeError, toast } from '../ui/toast'

/** Banda de portada de la tarjeta (imagen o color). */
export function Portada({ rq, alto = 'h-28' }: { rq: Pick<RqResumen, 'portadaUrl' | 'portadaColor'>; alto?: string }) {
  if (rq.portadaUrl) return <div className={`${alto} w-full bg-cover bg-center`} style={{ backgroundImage: `url(${urlApi(rq.portadaUrl)})` }} role="img" aria-label="Portada" />
  if (rq.portadaColor) return <div className={`${alto} w-full`} style={{ backgroundColor: rq.portadaColor }} aria-hidden />
  return null
}

/** Cambiar la portada de la tarjeta: imagen propia o color sólido (como en Trello). */
export function SelectorPortada({ rq }: { rq: Pick<RqResumen, 'id' | 'portadaUrl' | 'portadaColor'> }) {
  const portada = usePortada(rq.id)
  const [abierto, setAbierto] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  const poner = (req: { url?: string | null; color?: string | null }) =>
    portada.mutate(req, { onError: (e) => toast.error(mensajeDeError(e)) })

  async function subir(archivo: File) {
    setSubiendo(true)
    try {
      poner({ url: await subirImagenSuelta(archivo) })
    } catch (e) {
      toast.error(mensajeDeError(e))
    } finally {
      setSubiendo(false)
    }
  }

  return (
    <div ref={ref} className="relative">
      <button className="btn" aria-expanded={abierto} onClick={() => setAbierto((a) => !a)}>
        <IcImagen /> Portada
      </button>
      {abierto && (
        <div className="tarjeta absolute right-0 top-full z-30 mt-1 w-72 p-3 shadow-panel">
          <p className="etiqueta">Color</p>
          <div className="mb-3 grid grid-cols-4 gap-2">
            {COLORES_PORTADA.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Portada ${c}`}
                aria-pressed={rq.portadaColor === c && !rq.portadaUrl}
                className={`h-8 rounded-md border-2 ${rq.portadaColor === c && !rq.portadaUrl ? 'border-texto' : 'border-transparent'}`}
                style={{ backgroundColor: c }}
                onClick={() => poner({ color: c })}
              />
            ))}
          </div>
          <p className="etiqueta">Imagen</p>
          <div className="flex gap-2">
            <button className="btn flex-1" disabled={subiendo} onClick={() => entrada.current?.click()}>
              {subiendo ? 'Subiendo…' : 'Subir imagen…'}
            </button>
            <button className="btn" disabled={!rq.portadaUrl && !rq.portadaColor} onClick={() => poner({})}>
              Quitar
            </button>
          </div>
          <input
            ref={entrada}
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void subir(f)
            }}
          />
        </div>
      )}
    </div>
  )
}
