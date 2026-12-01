import { useState } from 'react'
import { useChecklist, useChecklistAcciones, useUsuarios } from '../api/hooks'
import { IcCerrar } from '../ui/Iconos'
import { mensajeDeError, toast } from '../ui/toast'
import { FotoUsuario } from './FotoUsuario'

interface Responsable {
  usuarioId: number
  nombre: string
}

/**
 * Lista de tareas del RQ. Cualquier rol marca/desmarca (QA valida); solo quien atiende el RQ agrega, borra o asigna.
 * Cada punto se puede asignar a cualquier desarrollador (también al coordinador o administrador): así un RQ largo se reparte
 * (2 puntos una persona, 2 otra…). Los responsables del RQ salen primero en la lista.
 */
export function ChecklistSeccion({ rqId, puedeEditar, responsables = [] }: { rqId: number; puedeEditar: boolean; responsables?: Responsable[] }) {
  const { data: items = [] } = useChecklist(rqId)
  const { data: usuarios = [] } = useUsuarios()
  const { agregar, actualizar, borrar } = useChecklistAcciones(rqId)
  const [nuevo, setNuevo] = useState('')
  const [nuevoResp, setNuevoResp] = useState<number | null>(null)

  const hechos = items.filter((i) => i.hecho).length
  const porcentaje = items.length ? Math.round((hechos / items.length) * 100) : 0
  const error = (e: unknown) => toast.error(mensajeDeError(e))
  // candidatos: desarrolladores (y coordinador/administrador) activos; primero los responsables del RQ
  const delRq = new Set(responsables.map((r) => r.usuarioId))
  const candidatos = usuarios
    .filter((u) => u.activo && u.roles.some((r) => r === 'DESARROLLADOR' || r === 'COORDINADOR' || r === 'ADMIN'))
    .map((u) => ({ usuarioId: u.id, nombre: u.nombre }))
    .sort((a, b) => Number(delRq.has(b.usuarioId)) - Number(delRq.has(a.usuarioId)) || a.nombre.localeCompare(b.nombre))
  const nombreDe = (id: number) => candidatos.find((r) => r.usuarioId === id)?.nombre ?? usuarios.find((u) => u.id === id)?.nombre ?? responsables.find((r) => r.usuarioId === id)?.nombre ?? 'Persona'
  const puedeAsignar = puedeEditar && candidatos.length > 0

  // avance por persona (solo si hay puntos asignados)
  const porPersona = new Map<number, { total: number; hechos: number }>()
  for (const i of items) {
    if (i.responsableId === null) continue
    const a = porPersona.get(i.responsableId) ?? { total: 0, hechos: 0 }
    a.total++
    if (i.hecho) a.hechos++
    porPersona.set(i.responsableId, a)
  }
  const sinAsignar = items.filter((i) => i.responsableId === null).length

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="etiqueta !mb-0">Checklist</p>
        {items.length > 0 && (
          <span className="text-xs text-suave">
            {hechos}/{items.length} · {porcentaje}%
          </span>
        )}
      </div>
      {items.length > 0 && (
        <div className="mb-3 h-1.5 overflow-hidden rounded-full bg-elevado" role="progressbar" aria-valuenow={porcentaje} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-ok transition-all" style={{ width: `${porcentaje}%` }} />
        </div>
      )}
      {porPersona.size > 0 && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {[...porPersona.entries()].map(([id, a]) => (
            <span key={id} className="flex items-center gap-1.5 rounded-full bg-elevado py-0.5 pl-0.5 pr-2.5 text-xs">
              <FotoUsuario usuarioId={id} nombre={nombreDe(id)} tam={18} />
              {nombreDe(id).split(' ')[0]} {a.hechos}/{a.total}
            </span>
          ))}
          {sinAsignar > 0 && <span className="rounded-full border border-dashed border-borde px-2.5 py-0.5 text-xs text-suave">{sinAsignar} sin asignar</span>}
        </div>
      )}
      <ul className="space-y-1">
        {items.map((i) => (
          <li key={i.id} className="group flex items-center gap-2.5 rounded-md px-1 py-1 hover:bg-elevado">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primario"
              checked={i.hecho}
              aria-label={i.texto}
              onChange={(e) => actualizar.mutate({ id: i.id, hecho: e.target.checked }, { onError: error })}
            />
            <span className={`flex-1 text-[13px] ${i.hecho ? 'text-suave line-through' : ''}`}>{i.texto}</span>
            {puedeAsignar ? (
              <select
                className="max-w-[10rem] rounded-md border border-borde bg-tarjeta px-1.5 py-0.5 text-xs text-texto outline-none focus:border-primario"
                aria-label={`Responsable de ${i.texto}`}
                value={i.responsableId ?? ''}
                onChange={(e) => actualizar.mutate({ id: i.id, responsableId: e.target.value ? Number(e.target.value) : null }, { onError: error })}
              >
                <option value="">Sin asignar</option>
                {i.responsableId !== null && !candidatos.some((r) => r.usuarioId === i.responsableId) && <option value={i.responsableId}>{nombreDe(i.responsableId)}</option>}
                {candidatos.map((r) => (
                  <option key={r.usuarioId} value={r.usuarioId}>
                    {r.nombre}
                    {delRq.has(r.usuarioId) ? ' · en este RQ' : ''}
                  </option>
                ))}
              </select>
            ) : (
              i.responsableId !== null && (
                <span className="flex items-center gap-1.5 text-xs text-suave" title={`Responsable: ${nombreDe(i.responsableId)}`}>
                  <FotoUsuario usuarioId={i.responsableId} nombre={nombreDe(i.responsableId)} tam={18} />
                  {nombreDe(i.responsableId).split(' ')[0]}
                </span>
              )
            )}
            {puedeEditar && (
              <button
                className="text-xs text-suave opacity-0 hover:text-error focus:opacity-100 group-hover:opacity-100"
                aria-label={`Quitar ${i.texto}`}
                onClick={() => borrar.mutate(i.id, { onError: error })}
              >
                <IcCerrar size={14} />
              </button>
            )}
          </li>
        ))}
        {items.length === 0 && <li className="py-1 text-xs text-suave">Sin ítems todavía.</li>}
      </ul>
      {puedeEditar && (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const t = nuevo.trim()
            if (!t) return
            agregar.mutate({ texto: t, responsableId: nuevoResp }, { onSuccess: () => setNuevo(''), onError: error })
          }}
        >
          <input className="input" placeholder="Agregar ítem…" maxLength={255} value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
          {puedeAsignar && (
            <select className="input !w-40 shrink-0" aria-label="Asignar el nuevo punto a" value={nuevoResp ?? ''} onChange={(e) => setNuevoResp(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Sin asignar</option>
              {candidatos.map((r) => (
                <option key={r.usuarioId} value={r.usuarioId}>
                  {r.nombre}
                  {delRq.has(r.usuarioId) ? ' · en este RQ' : ''}
                </option>
              ))}
            </select>
          )}
          <button className="btn" disabled={agregar.isPending || !nuevo.trim()}>
            Agregar
          </button>
        </form>
      )}
    </div>
  )
}
