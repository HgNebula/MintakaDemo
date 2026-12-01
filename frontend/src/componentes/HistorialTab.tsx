import { useHistorial } from '../api/hooks'
import { fechaHora, NOMBRE_CAMPO } from '../ui/formato'
import { IcFlechaAdelante } from '../ui/Iconos'

export function HistorialTab({ rqId }: { rqId: number }) {
  const { data: items = [], isLoading } = useHistorial(rqId)

  if (isLoading) return <p className="text-suave">Cargando…</p>
  if (items.length === 0) return <p className="py-6 text-center text-suave">Sin movimientos.</p>

  return (
    <ol className="relative ml-2 border-l border-borde">
      {items.map((h, i) => (
        <li key={i} className="mb-5 ml-4">
          <span
            className={`absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ${h.tipo === 'ESTADO' ? 'bg-primario' : 'bg-suave'}`}
          />
          <p className="text-xs text-suave">
            {fechaHora(h.fecha)} · {h.usuario}
          </p>
          <p className="mt-0.5">
            <span className="font-medium">{NOMBRE_CAMPO[h.campo] ?? h.campo}</span>:{' '}
            {h.anterior && <span className="text-suave line-through">{h.anterior}</span>}
            {h.anterior && <IcFlechaAdelante size={13} className="mx-1 inline text-suave" />}
            <span>{h.nuevo ?? '—'}</span>
          </p>
          {h.comentario && <p className="mt-1 rounded-md bg-elevado px-2.5 py-1.5 text-[13px] text-suave">“{h.comentario}”</p>}
        </li>
      ))}
    </ol>
  )
}
