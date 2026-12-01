import { useEffect, useRef, useState } from 'react'
import { subirImagenSuelta, useCambiarFondo, useFondo } from '../api/hooksExtra'
import { IcPaleta } from '../ui/Iconos'
import { COLORES_FONDO, DEGRADADOS, estiloFondo } from '../ui/fondo'
import { mensajeDeError, toast } from '../ui/toast'

/** "Cambiar fondo" (estilo Trello): colores, degradados o una imagen propia. Es personal de cada usuario. */
export function SelectorFondo() {
  const { data } = useFondo()
  const cambiar = useCambiarFondo()
  const [abierto, setAbierto] = useState(false)
  const [subiendo, setSubiendo] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const actual = data?.fondo ?? null

  useEffect(() => {
    if (!abierto) return
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false)
    }
    document.addEventListener('mousedown', fuera)
    return () => document.removeEventListener('mousedown', fuera)
  }, [abierto])

  const poner = (f: string | null) => cambiar.mutate(f, { onError: (e) => toast.error(mensajeDeError(e)) })

  async function subir(archivo: File) {
    setSubiendo(true)
    try {
      poner(`img:${await subirImagenSuelta(archivo)}`)
    } catch (e) {
      toast.error(mensajeDeError(e))
    } finally {
      setSubiendo(false)
    }
  }

  const Muestra = ({ valor, estilo, nombre }: { valor: string; estilo: React.CSSProperties; nombre: string }) => (
    <button
      type="button"
      title={nombre}
      aria-label={`Fondo ${nombre}`}
      aria-pressed={actual === valor}
      onClick={() => poner(valor)}
      className={`h-12 rounded-lg border-2 transition ${actual === valor ? 'border-primario ring-2 ring-primario/30' : 'border-transparent hover:scale-105'}`}
      style={estilo}
    />
  )

  return (
    <div ref={ref} className="relative">
      <button className="btn" aria-expanded={abierto} onClick={() => setAbierto((a) => !a)}>
        <IcPaleta /> Fondo
      </button>
      {abierto && (
        <div className="tarjeta absolute right-0 top-full z-30 mt-2 w-80 p-4 shadow-panel">
          <h3 className="mb-3 font-display text-sm font-bold">Cambiar fondo</h3>
          <p className="etiqueta">Degradados</p>
          <div className="mb-3 grid grid-cols-3 gap-2">
            {DEGRADADOS.map((d) => (
              <Muestra key={d.clave} valor={`grad:${d.clave}`} estilo={estiloFondo(`grad:${d.clave}`)!} nombre={d.nombre} />
            ))}
          </div>
          <p className="etiqueta">Colores</p>
          <div className="mb-3 grid grid-cols-4 gap-2">
            {COLORES_FONDO.map((c) => (
              <Muestra key={c} valor={`color:${c}`} estilo={{ background: c }} nombre={c} />
            ))}
          </div>
          <p className="etiqueta">Imagen propia</p>
          <div className="flex gap-2">
            <button className="btn flex-1" disabled={subiendo} onClick={() => entrada.current?.click()}>
              {subiendo ? 'Subiendo…' : 'Subir imagen…'}
            </button>
            <button className="btn" disabled={!actual} onClick={() => poner(null)}>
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
          <p className="mt-3 text-[11px] text-suave">Solo lo ves tú. Se aplica a la pantalla de requerimientos.</p>
        </div>
      )}
    </div>
  )
}
