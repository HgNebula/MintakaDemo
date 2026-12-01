import { useState, type FormEvent } from 'react'
import { useFaseAcciones } from '../api/hooksTrabajo'
import type { Fase } from '../api/tipos'
import { Modal } from '../ui/Modal'
import { mensajeDeError, toast } from '../ui/toast'
import { SelectorResponsables } from './SelectorResponsables'

export type FaseAsignable = Pick<Fase, 'id' | 'rqId' | 'codigo' | 'titulo'> & Partial<Pick<Fase, 'responsable' | 'fechaInicio' | 'fechaFin'>>

/** Asignar una fase a UNA persona con fecha de inicio y de fin (obligatorias). Solo el coordinador/administrador. */
export function ModalAsignarFase({ fase, onCerrar, responsableInicial }: { fase: FaseAsignable; onCerrar: () => void; responsableInicial?: number }) {
  const { asignar } = useFaseAcciones(fase.rqId)
  const [responsableId, setResponsableId] = useState<number | null>(fase.responsable?.usuarioId ?? responsableInicial ?? null)
  const [inicio, setInicio] = useState(fase.fechaInicio ?? '')
  const [fin, setFin] = useState(fase.fechaFin ?? '')
  const invertidas = !!inicio && !!fin && fin < inicio
  const completo = responsableId !== null && !!inicio && !!fin && !invertidas

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!completo) return
    try {
      await asignar.mutateAsync({ id: fase.id, responsableId, fechaInicio: inicio, fechaFin: fin })
      toast.ok(`${fase.codigo} asignada`)
      onCerrar()
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  return (
    <Modal titulo={`Asignar fase ${fase.codigo}`} onCerrar={onCerrar} ancho="max-w-lg">
      <form onSubmit={(e) => void enviar(e)} className="space-y-4">
        <p className="text-sm text-suave">{fase.titulo}</p>
        <div>
          <p className="etiqueta">Responsable * <span className="normal-case text-suave/80">(una persona por fase)</span></p>
          {/* el selector es de varios: aquí se queda con la última elección */}
          <SelectorResponsables seleccion={responsableId === null ? [] : [responsableId]} onCambiar={(ids) => setResponsableId(ids.length ? ids[ids.length - 1]! : null)} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="etiqueta" htmlFor="fase-inicio">Fecha de inicio *</label>
            <input id="fase-inicio" type="date" className="input" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="fase-fin">Fecha de fin *</label>
            <input id="fase-fin" type="date" className="input" required min={inicio || undefined} value={fin} onChange={(e) => setFin(e.target.value)} aria-invalid={invertidas} />
            {invertidas && <p className="mt-1 text-xs text-error">La fecha fin no puede ser anterior al inicio</p>}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn btn-primario" disabled={!completo || asignar.isPending}>Asignar fase</button>
        </div>
      </form>
    </Modal>
  )
}
