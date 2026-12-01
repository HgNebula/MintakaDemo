import { useState, type ReactNode } from 'react'
import type { Estado, RqResumen } from '../api/tipos'
import { useTransicion } from '../api/hooks'
import { IcFlechaAdelante } from '../ui/Iconos'
import { Modal } from '../ui/Modal'
import { mensajeDeError, toast } from '../ui/toast'
import { EstadoBadge } from './EstadoBadge'
import { ModalAsignar } from './ModalAsignar'

interface Pendiente {
  rq: RqResumen
  destino: Estado
}

/**
 * Cambio de estado con comentario opcional (útil al rechazar en Calidad).
 * Devuelve la función para iniciarlo y el modal que el componente debe renderizar.
 */
export function useCambioEstado(): [(rq: RqResumen, destino: Estado) => void, ReactNode] {
  const [pendiente, setPendiente] = useState<Pendiente | null>(null)
  const [comentario, setComentario] = useState('')
  const transicion = useTransicion()

  const cerrar = () => {
    setPendiente(null)
    setComentario('')
  }

  async function confirmar() {
    if (!pendiente) return
    try {
      await transicion.mutateAsync({
        id: pendiente.rq.id,
        estadoDestinoId: pendiente.destino.id,
        comentario: comentario.trim() || undefined,
      })
      toast.ok(`${pendiente.rq.codigo} → ${pendiente.destino.nombre}`)
      cerrar()
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  // Asignar (Pendiente → Asignado) pide responsables y fechas: lo hace el modal de asignación, no el de comentario.
  const esAsignar = !!pendiente && pendiente.rq.estado.esInicial && pendiente.destino.codigo === 'ASIGNADO'

  const modal = pendiente && esAsignar ? (
    <ModalAsignar rq={pendiente.rq} onCerrar={cerrar} />
  ) : pendiente && (
    <Modal titulo={`Cambiar estado de ${pendiente.rq.codigo}`} onCerrar={cerrar}>
      <div className="mb-4 flex items-center gap-2">
        <EstadoBadge estado={pendiente.rq.estado} />
        <IcFlechaAdelante size={16} className="text-suave" />
        <EstadoBadge estado={pendiente.destino} />
      </div>
      <label className="etiqueta" htmlFor="comentario-estado">
        Comentario (opcional)
      </label>
      <textarea
        id="comentario-estado"
        className="input min-h-24 resize-y"
        value={comentario}
        maxLength={500}
        autoFocus
        onChange={(e) => setComentario(e.target.value)}
        placeholder="Ej.: faltan casos de prueba en el flujo de pago"
      />
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn" onClick={cerrar}>
          Cancelar
        </button>
        <button className="btn btn-primario" disabled={transicion.isPending} onClick={() => void confirmar()}>
          Confirmar
        </button>
      </div>
    </Modal>
  )

  return [(rq, destino) => setPendiente({ rq, destino }), modal]
}
