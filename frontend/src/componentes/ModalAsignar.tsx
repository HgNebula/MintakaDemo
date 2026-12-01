import { useState, type FormEvent } from 'react'
import { useResponsables } from '../api/hooks'
import type { RqResumen } from '../api/tipos'
import { Modal } from '../ui/Modal'
import { mensajeDeError, toast } from '../ui/toast'
import { SelectorResponsables } from './SelectorResponsables'

/**
 * Asignar un RQ: responsables + fecha de inicio y de fin (las tres cosas son obligatorias; el coordinador acuerda las fechas con el
 * desarrollador). Si el RQ estaba Pendiente, el servidor lo pasa solo a Asignado.
 */
export function ModalAsignar({ rq, onCerrar, responsableInicial }: { rq: RqResumen; onCerrar: () => void; responsableInicial?: number }) {
  const asignar = useResponsables()
  const [ids, setIds] = useState<number[]>(() => {
    const actuales = rq.responsables.map((r) => r.usuarioId)
    return responsableInicial !== undefined && !actuales.includes(responsableInicial) ? [...actuales, responsableInicial] : actuales
  })
  const [inicio, setInicio] = useState(rq.fechaInicio ?? '')
  const [fin, setFin] = useState(rq.fechaFin ?? '')
  const invertidas = !!inicio && !!fin && fin < inicio
  const completo = ids.length > 0 && !!inicio && !!fin && !invertidas

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!completo) return
    try {
      await asignar.mutateAsync({ id: rq.id, usuarioIds: ids, fechaInicio: inicio, fechaFin: fin, version: rq.version })
      toast.ok(`${rq.codigo} asignado`)
      onCerrar()
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  return (
    <Modal titulo={`Asignar ${rq.codigo}`} onCerrar={onCerrar} ancho="max-w-lg">
      <form onSubmit={(e) => void enviar(e)} className="space-y-4">
        <p className="text-sm text-suave">{rq.titulo}</p>
        <div>
          <p className="etiqueta">Responsables *</p>
          <SelectorResponsables seleccion={ids} onCambiar={setIds} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="etiqueta" htmlFor="asignar-inicio">Fecha de inicio *</label>
            <input id="asignar-inicio" type="date" className="input" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="asignar-fin">Fecha de fin *</label>
            <input id="asignar-fin" type="date" className="input" required min={inicio || undefined} value={fin} onChange={(e) => setFin(e.target.value)} aria-invalid={invertidas} />
            {invertidas && <p className="mt-1 text-xs text-error">La fecha fin no puede ser anterior al inicio</p>}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn btn-primario" disabled={!completo || asignar.isPending}>Asignar</button>
        </div>
      </form>
    </Modal>
  )
}
