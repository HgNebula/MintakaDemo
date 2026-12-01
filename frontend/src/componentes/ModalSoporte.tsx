import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useClientes, useHerramientas } from '../api/hooks'
import { useSoporteAcciones } from '../api/hooksTrabajo'
import type { Soporte } from '../api/tipos'
import { duracion } from '../ui/fases'
import { Modal } from '../ui/Modal'
import { reducirImagen } from '../ui/reducirImagen'
import { urlApi } from '../ui/rutas'
import { mensajeDeError, toast } from '../ui/toast'

/** Minutos transcurridos desde un instante ISO (se actualiza cada 30 s mientras el componente está montado). */
export function useMinutosDesde(inicio: string | null): number {
  const calcular = () => (inicio ? Math.max(0, Math.round((Date.now() - new Date(inicio).getTime()) / 60_000)) : 0)
  const [min, setMin] = useState(calcular)
  useEffect(() => {
    setMin(calcular())
    const t = window.setInterval(() => setMin(calcular()), 30_000)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inicio])
  return min
}

/** Elegir la imagen del correo que concluye el soporte (se reduce al enviarla). */
function CampoImagen({ id, etiqueta, archivo, onCambio }: { id: string; etiqueta: string; archivo: File | null; onCambio: (f: File | null) => void }) {
  const vista = useMemo(() => (archivo ? URL.createObjectURL(archivo) : null), [archivo])
  useEffect(() => () => { if (vista) URL.revokeObjectURL(vista) }, [vista])
  return (
    <div>
      <label className="etiqueta" htmlFor={id}>{etiqueta}</label>
      <input id={id} type="file" accept="image/*" className="input" onChange={(e) => onCambio(e.target.files?.[0] ?? null)} />
      {vista && <img src={vista} alt="Vista previa de la imagen elegida" className="mt-2 max-h-40 rounded-lg border border-borde object-contain" />}
    </div>
  )
}

/**
 * Registro rápido de un soporte (alguien pidió ayuda con una app): título, cliente y herramienta. Nace «en curso» con la hora actual;
 * si ya lo terminaste, marca la casilla, indica cuántos minutos tomó y, si quieres, adjunta la imagen del correo de cierre (opcional).
 * Un soporte en curso solo se cierra subiendo esa imagen (ver ModalCerrarSoporte).
 * Con `soporte` se edita uno existente (título, cliente, herramienta, nota y, si está cerrado, los minutos) y se puede eliminar.
 */
export function ModalSoporte({ soporte, onCerrar }: { soporte?: Soporte; onCerrar: () => void }) {
  const { data: clientes = [] } = useClientes()
  const { data: herramientas = [] } = useHerramientas()
  const { crear, actualizar, eliminar, subirEvidencia } = useSoporteAcciones()
  const [titulo, setTitulo] = useState(soporte?.titulo ?? '')
  const [clienteId, setClienteId] = useState<number | null>(soporte?.cliente?.id ?? null)
  const [herramientaId, setHerramientaId] = useState<number | null>(soporte?.herramienta?.id ?? null)
  const [nota, setNota] = useState(soporte?.nota ?? '')
  const [terminado, setTerminado] = useState(false)
  const [evidencia, setEvidencia] = useState<File | null>(null)
  const [minutos, setMinutos] = useState(soporte && !soporte.enCurso ? String(soporte.minutos) : '15')
  const pideMinutos = soporte ? !soporte.enCurso : terminado
  const minutosOk = !pideMinutos || (Number(minutos) >= 1 && Number(minutos) <= 1440)
  const ocupado = crear.isPending || actualizar.isPending || eliminar.isPending || subirEvidencia.isPending

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!titulo.trim() || !minutosOk) return
    const base = { titulo: titulo.trim(), clienteId, herramientaId, nota: nota.trim() || null }
    try {
      if (soporte) {
        await actualizar.mutateAsync({ id: soporte.id, ...base, minutos: pideMinutos ? Number(minutos) : undefined })
        if (evidencia) await subirEvidencia.mutateAsync({ id: soporte.id, imagen: await reducirImagen(evidencia) })
        toast.ok('Soporte actualizado')
      } else {
        const creado = await crear.mutateAsync({ ...base, terminado, minutos: terminado ? Number(minutos) : undefined })
        if (terminado && evidencia) await subirEvidencia.mutateAsync({ id: creado.id, imagen: await reducirImagen(evidencia) })
        toast.ok(terminado ? 'Soporte registrado' : 'Soporte en curso: al terminar, ciérralo con la imagen del correo de cierre')
      }
      onCerrar()
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  async function borrar() {
    if (!soporte || !window.confirm('¿Eliminar este soporte? Dejará de contar en los indicadores.')) return
    try {
      await eliminar.mutateAsync(soporte.id)
      onCerrar()
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  return (
    <Modal titulo={soporte ? 'Soporte' : 'Registrar soporte'} onCerrar={onCerrar}>
      <form onSubmit={(e) => void enviar(e)} className="space-y-3">
        <div>
          <label className="etiqueta" htmlFor="soporte-titulo">¿Qué pasó? *</label>
          <input id="soporte-titulo" className="input" autoFocus required maxLength={255} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej.: la app no sincroniza los pedidos" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="etiqueta" htmlFor="soporte-herr">Herramienta</label>
            <select id="soporte-herr" className="input" value={herramientaId ?? ''} onChange={(e) => setHerramientaId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">—</option>
              {herramientas.map((h) => (
                <option key={h.id} value={h.id}>{h.nombre}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="etiqueta" htmlFor="soporte-cliente">Cliente / cuenta</label>
            <select id="soporte-cliente" className="input" value={clienteId ?? ''} onChange={(e) => setClienteId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">—</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>{c.nombre}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className="etiqueta" htmlFor="soporte-nota">Nota <span className="normal-case text-suave/80">(opcional)</span></label>
          <textarea id="soporte-nota" className="input min-h-16 resize-y" maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Quién lo pidió, qué se hizo…" />
        </div>
        {!soporte && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={terminado} onChange={(e) => setTerminado(e.target.checked)} /> Ya lo terminé (registrarlo cerrado)
          </label>
        )}
        {pideMinutos && (
          <div>
            <label className="etiqueta" htmlFor="soporte-min">Minutos que tomó *</label>
            <input id="soporte-min" type="number" min={1} max={1440} className="input w-32" value={minutos} onChange={(e) => setMinutos(e.target.value)} aria-invalid={!minutosOk} />
          </div>
        )}
        {pideMinutos && (
          <>
            <CampoImagen id="soporte-evidencia" etiqueta="Imagen del correo de cierre (opcional)" archivo={evidencia} onCambio={setEvidencia} />
            {soporte?.evidenciaUrl && !evidencia && (
              <p className="text-xs text-suave">
                Ya tiene imagen de cierre:{' '}
                <a className="text-primario underline" href={urlApi(soporte.evidenciaUrl)} target="_blank" rel="noreferrer">verla</a>. Elige otra arriba para reemplazarla.
              </p>
            )}
          </>
        )}
        {!soporte && !terminado && <p className="rounded-lg border border-dashed border-borde px-3 py-2 text-xs text-suave">Se guarda «en curso» con la hora de ahora. Al terminar, ciérralo subiendo la imagen del correo que concluye el soporte; los minutos se calculan solos.</p>}
        <div className="flex items-center justify-between pt-1">
          {soporte ? (
            <button type="button" className="btn btn-peligro" onClick={() => void borrar()} disabled={ocupado}>Eliminar</button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
            <button type="submit" className="btn btn-primario" disabled={!titulo.trim() || !minutosOk || ocupado}>{soporte ? 'Guardar' : terminado ? 'Registrar' : 'Empezar soporte'}</button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

/** Cierra un soporte en curso: hay que subir la imagen del correo que lo concluye; propone el tiempo transcurrido y se puede corregir. */
export function ModalCerrarSoporte({ soporte, onCerrar }: { soporte: Soporte; onCerrar: () => void }) {
  const { cerrar, subirEvidencia } = useSoporteAcciones()
  const transcurridos = useMinutosDesde(soporte.inicio)
  const [minutos, setMinutos] = useState<string | null>(null)
  const [evidencia, setEvidencia] = useState<File | null>(null)
  const valor = minutos ?? String(Math.max(1, Math.min(transcurridos, 480)))
  const ok = Number(valor) >= 1 && Number(valor) <= 1440
  const tieneImagen = !!soporte.evidenciaUrl || !!evidencia
  const ocupado = cerrar.isPending || subirEvidencia.isPending

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!ok || !tieneImagen) return
    try {
      if (evidencia) await subirEvidencia.mutateAsync({ id: soporte.id, imagen: await reducirImagen(evidencia) })
      await cerrar.mutateAsync({ id: soporte.id, minutos: Number(valor) })
      toast.ok(`Soporte cerrado: ${duracion(Number(valor))}`)
      onCerrar()
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  return (
    <Modal titulo="Cerrar soporte" onCerrar={onCerrar}>
      <form onSubmit={(e) => void enviar(e)} className="space-y-3">
        <p className="text-sm">{soporte.titulo}</p>
        <p className="text-xs text-suave">Lleva {duracion(transcurridos)} desde que lo empezaste. Corrige los minutos si no fue tiempo continuo.</p>
        <div>
          <label className="etiqueta" htmlFor="cerrar-min">Minutos *</label>
          <input id="cerrar-min" type="number" min={1} max={1440} autoFocus className="input w-32" value={valor} onChange={(e) => setMinutos(e.target.value)} aria-invalid={!ok} />
        </div>
        <CampoImagen id="cerrar-evidencia" etiqueta={soporte.evidenciaUrl ? 'Imagen del correo de cierre (ya subida; elige otra para reemplazarla)' : 'Imagen del correo que concluye el soporte *'} archivo={evidencia} onCambio={setEvidencia} />
        {!tieneImagen && <p className="text-xs text-suave">Para cerrar el soporte hay que subir la captura del correo que enviaste concluyéndolo.</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn btn-primario" disabled={!ok || !tieneImagen || ocupado}>{ocupado ? 'Cerrando…' : 'Cerrar soporte'}</button>
        </div>
      </form>
    </Modal>
  )
}

/** Avisar al coordinador (y a los administradores, por la campana) de que estás atascado con este soporte. */
export function ModalAyudaSoporte({ soporte, onCerrar }: { soporte: Soporte; onCerrar: () => void }) {
  const { pedirAyuda } = useSoporteAcciones()
  const [mensaje, setMensaje] = useState('')

  async function enviar(e: FormEvent) {
    e.preventDefault()
    try {
      const r = await pedirAyuda.mutateAsync({ id: soporte.id, mensaje: mensaje.trim() })
      toast.ok(r.avisados > 0 ? 'Listo: avisamos al coordinador' : 'No hay a quién avisar en este momento')
      onCerrar()
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  return (
    <Modal titulo="Pedir ayuda al coordinador" onCerrar={onCerrar}>
      <form onSubmit={(e) => void enviar(e)} className="space-y-3">
        <p className="text-sm">{soporte.titulo}</p>
        <p className="text-xs text-suave">Le llegará un aviso en la campana al coordinador y a los administradores, con el nombre del soporte y lo que escribas aquí.</p>
        <div>
          <label className="etiqueta" htmlFor="ayuda-msg">¿En qué te trabaste? <span className="normal-case text-suave/80">(opcional)</span></label>
          <textarea id="ayuda-msg" className="input min-h-20 resize-y" autoFocus maxLength={300} value={mensaje} onChange={(e) => setMensaje(e.target.value)} placeholder="Ej.: no tengo acceso a la base del cliente" />
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn btn-primario" disabled={pedirAyuda.isPending}>{pedirAyuda.isPending ? 'Enviando…' : 'Avisar al coordinador'}</button>
        </div>
      </form>
    </Modal>
  )
}
