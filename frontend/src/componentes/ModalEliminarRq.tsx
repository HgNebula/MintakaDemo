import { useState } from 'react'
import { useEliminacionAcciones, useImpacto, type Solicitud } from '../api/hooksExtra'
import { useEliminarRq } from '../api/hooks'
import { IcAdvertencia, IcChecklist, IcClip, IcComentario, IcDocumento, IcGrupo, IcNota } from '../ui/Iconos'
import { Modal } from '../ui/Modal'
import { mensajeDeError, toast } from '../ui/toast'

type Modo = 'eliminar' | 'solicitar' | 'resolver'

interface Props {
  rqId: number
  modo: Modo
  /** Solo en modo "resolver": la solicitud que se está revisando. */
  solicitud?: Solicitud
  onCerrar: () => void
  onHecho: () => void
}

/**
 * Antes de eliminar un RQ se muestra qué documentación y actividad tiene (notas, especificación, adjuntos…).
 *  - eliminar : un administrador elimina directamente (va a la papelera, se puede restaurar)
 *  - solicitar: cualquier otro rol pide la eliminación con un motivo
 *  - resolver : un administrador aprueba o rechaza una solicitud
 */
export function ModalEliminarRq({ rqId, modo, solicitud, onCerrar, onHecho }: Props) {
  const { data: i, isLoading } = useImpacto(rqId)
  const eliminar = useEliminarRq()
  const { solicitar, aprobar, rechazar } = useEliminacionAcciones()
  const [entiendo, setEntiendo] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [comentario, setComentario] = useState('')
  const ocupado = eliminar.isPending || solicitar.isPending || aprobar.isPending || rechazar.isPending

  const tieneDocs = !!i && (i.tieneEspecificacion || i.notas > 0)
  const error = (e: unknown) => toast.error(mensajeDeError(e))

  const titulo =
    modo === 'eliminar' ? 'Eliminar requerimiento' : modo === 'solicitar' ? 'Solicitar eliminación' : 'Solicitud de eliminación'

  return (
    <Modal titulo={titulo} onCerrar={onCerrar} ancho="max-w-lg">
      {isLoading && <p className="text-suave">Revisando el contenido del RQ…</p>}
      {i && (
        <div className="space-y-4">
          <p>
            <span className="font-mono text-xs font-medium text-codigo">{i.codigo}</span>
            <span className="ml-2 font-display font-bold">{i.titulo}</span>
          </p>

          {modo === 'resolver' && solicitud && (
            <div className="rounded-lg border border-borde bg-elevado p-3 text-[13px]">
              <p className="text-xs text-suave">Solicitada por {solicitud.solicitante}</p>
              <p className="mt-1">«{solicitud.motivo}»</p>
            </div>
          )}

          <div className={`rounded-lg border p-3 text-[13px] ${tieneDocs ? 'border-aviso/50 bg-aviso/10' : 'border-borde bg-elevado'}`}>
            <p className="mb-2 flex items-center gap-1.5 font-semibold">
              {tieneDocs && <IcAdvertencia size={16} className="text-aviso" />}
              {tieneDocs ? 'Este RQ tiene documentación escrita' : 'Contenido del RQ'}
            </p>
            <ul className="space-y-1.5">
              <li className="flex items-center gap-2">
                <IcDocumento className="text-suave" /> Especificación: <strong>{i.tieneEspecificacion ? 'sí, con contenido' : 'vacía'}</strong>
              </li>
              <li className="flex items-start gap-2">
                <IcNota className="mt-0.5 shrink-0 text-suave" />
                <span>
                  Notas: <strong>{i.notas}</strong>
                  {i.tituloNotas.length > 0 && <span className="text-suave"> — {i.tituloNotas.join(' · ')}</span>}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <IcClip className="text-suave" /> Adjuntos: <strong>{i.adjuntos}</strong>
                <IcComentario className="ml-2 text-suave" /> Comentarios: <strong>{i.comentarios}</strong>
              </li>
              <li className="flex items-center gap-2">
                <IcChecklist className="text-suave" /> Checklist: <strong>{i.checklistTotal === 0 ? 'sin ítems' : `${i.checklistHechos}/${i.checklistTotal}`}</strong>
                <IcGrupo className="ml-2 text-suave" /> Responsables: <strong>{i.responsables}</strong>
              </li>
            </ul>
            {i.extracto && <p className="mt-2 line-clamp-3 border-t border-borde pt-2 text-xs text-suave">«{i.extracto}»</p>}
          </div>

          <p className="text-xs text-suave">
            {modo === 'solicitar'
              ? 'Un administrador o el coordinador revisará tu solicitud. El RQ no se elimina hasta que la apruebe.'
              : 'El RQ y todo lo anterior pasan a la papelera: dejan de verse, pero un administrador o el coordinador puede restaurarlos.'}
          </p>

          {modo === 'solicitar' && (
            <div>
              <label className="etiqueta" htmlFor="motivo-elim">Motivo *</label>
              <textarea id="motivo-elim" className="input min-h-20 resize-y" maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: se duplicó con RQEC0000123" autoFocus />
            </div>
          )}

          {modo === 'resolver' && (
            <div>
              <label className="etiqueta" htmlFor="coment-elim">Comentario (opcional)</label>
              <input id="coment-elim" className="input" maxLength={500} value={comentario} onChange={(e) => setComentario(e.target.value)} />
            </div>
          )}

          {modo !== 'solicitar' && (
            <label className="flex cursor-pointer items-start gap-2 text-[13px]">
              <input type="checkbox" className="mt-0.5 accent-primario" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} />
              <span>
                Entiendo lo que contiene este RQ{tieneDocs ? ' y que su documentación dejará de estar visible' : ''}.
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button className="btn" onClick={onCerrar} disabled={ocupado}>Cancelar</button>

            {modo === 'eliminar' && (
              <button
                className="btn btn-primario"
                disabled={!entiendo || ocupado}
                onClick={() => eliminar.mutate(rqId, { onSuccess: () => { toast.ok(`${i.codigo} enviado a la papelera`); onHecho() }, onError: error })}
              >
                Eliminar
              </button>
            )}

            {modo === 'solicitar' && (
              <button
                className="btn btn-primario"
                disabled={!motivo.trim() || ocupado || i.solicitudPendiente}
                onClick={() => solicitar.mutate({ rqId, motivo: motivo.trim() }, { onSuccess: () => { toast.ok('Solicitud enviada a los administradores'); onHecho() }, onError: error })}
              >
                {i.solicitudPendiente ? 'Ya hay una solicitud pendiente' : 'Enviar solicitud'}
              </button>
            )}

            {modo === 'resolver' && solicitud && (
              <>
                <button
                  className="btn"
                  disabled={ocupado}
                  onClick={() => rechazar.mutate({ id: solicitud.id, comentario: comentario.trim() || undefined }, { onSuccess: () => { toast.ok('Solicitud rechazada'); onHecho() }, onError: error })}
                >
                  Rechazar
                </button>
                <button
                  className="btn btn-primario"
                  disabled={!entiendo || ocupado}
                  onClick={() => aprobar.mutate({ id: solicitud.id, comentario: comentario.trim() || undefined }, { onSuccess: () => { toast.ok(`${i.codigo} enviado a la papelera`); onHecho() }, onError: error })}
                >
                  Aprobar y eliminar
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}
