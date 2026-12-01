import type { RqResumen } from '../api/tipos'
import { IcChecklist, IcClip, IcComentario } from '../ui/Iconos'

type Datos = Pick<RqResumen, 'adjuntos' | 'comentarios' | 'checklistTotal' | 'checklistHechos'> & Partial<Pick<RqResumen, 'fasesTotal' | 'fasesFinalizadas'>>

/** Adjuntos · comentarios · checklist (n/m), como en las tarjetas y filas de referencia. */
export function Contadores({ rq, checklist = true }: { rq: Datos; checklist?: boolean }) {
  const item = 'inline-flex items-center gap-1 text-xs text-suave'
  return (
    <span className="inline-flex items-center gap-3">
      <span className={item} title={`${rq.adjuntos} adjunto(s)`}>
        <IcClip /> {rq.adjuntos}
      </span>
      <span className={item} title={`${rq.comentarios} comentario(s)`}>
        <IcComentario /> {rq.comentarios}
      </span>
      {!!rq.fasesTotal && (
        <span className={`${item} ${rq.fasesFinalizadas === rq.fasesTotal ? '!text-ok' : ''}`} title="Fases finalizadas / total">
          Fases {rq.fasesFinalizadas ?? 0}/{rq.fasesTotal}
        </span>
      )}
      {checklist && rq.checklistTotal > 0 && (
        <span
          className={`${item} ${rq.checklistHechos === rq.checklistTotal ? '!text-ok' : ''}`}
          title="Checklist: ítems hechos / total"
        >
          <IcChecklist /> {rq.checklistHechos}/{rq.checklistTotal}
        </span>
      )}
    </span>
  )
}
