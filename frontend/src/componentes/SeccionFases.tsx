import { useState, type FormEvent } from 'react'
import { useHerramientas } from '../api/hooks'
import { useFaseAcciones, useFases } from '../api/hooksTrabajo'
import type { Fase, RqResumen } from '../api/tipos'
import { useAuth } from '../auth/AuthContext'
import { COLOR_FASE, ETIQUETA_FASE, siguienteFase } from '../ui/fases'
import { fechaCorta } from '../ui/formato'
import { IcEliminar } from '../ui/Iconos'
import { usePermisos } from '../ui/permisos'
import { mensajeDeError, toast } from '../ui/toast'
import { HerramientaChip } from './Chips'
import { ModalAsignarFase } from './ModalAsignarFase'

/**
 * Fases del RQ: un RQ grande se divide en partes (p. ej. «Móvil» y «Web»), cada una con su responsable, fechas y estado.
 * Quien atiende el RQ propone las fases; el coordinador las asigna (le llega un aviso y le queda pendiente en «Por atender»).
 */
export function SeccionFases({ rq }: { rq: RqResumen }) {
  const { usuario } = useAuth()
  const permisos = usePermisos()
  const { data: fases = [] } = useFases(rq.id)
  const { data: herramientas = [] } = useHerramientas()
  const acciones = useFaseAcciones(rq.id)
  const [agregando, setAgregando] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [herramientaId, setHerramientaId] = useState<number | null>(null)
  const [asignando, setAsignando] = useState<Fase | null>(null)

  const puedeDividir = permisos.puedeDividir(rq) && !rq.estado.esFinal
  const finalizadas = fases.filter((f) => f.estado === 'FINALIZADO').length

  async function agregar(e: FormEvent) {
    e.preventDefault()
    if (!titulo.trim()) return
    try {
      const f = await acciones.crear.mutateAsync({ titulo: titulo.trim(), herramientaId })
      toast.ok(permisos.gestor ? `${f.codigo} creada: asígnala a una persona` : `${f.codigo} creada: el coordinador ya tiene el aviso para asignarla`)
      setTitulo('')
      setHerramientaId(null)
      setAgregando(false)
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  async function mover(f: Fase, destino: Fase['estado']) {
    try {
      await acciones.mover.mutateAsync({ id: f.id, estado: destino })
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  async function quitar(f: Fase) {
    if (!window.confirm(`¿Eliminar la fase ${f.codigo}?`)) return
    try {
      await acciones.eliminar.mutateAsync(f.id)
    } catch (err) {
      toast.error(mensajeDeError(err))
    }
  }

  if (fases.length === 0 && !puedeDividir) return null

  return (
    <section>
      <div className="mb-2 flex items-center justify-between">
        <p className="etiqueta !mb-0">
          Fases {fases.length > 0 && <span className="normal-case text-suave">· {finalizadas} de {fases.length} finalizadas</span>}
        </p>
        {puedeDividir && !agregando && (
          <button type="button" className="rounded-full border border-dashed border-borde px-2 py-0.5 text-xs text-suave hover:text-texto" onClick={() => setAgregando(true)}>
            + Dividir en fases
          </button>
        )}
      </div>
      {fases.length > 0 && (
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-elevado" aria-hidden>
          <div className="h-full rounded-full bg-ok" style={{ width: `${(finalizadas / fases.length) * 100}%` }} />
        </div>
      )}

      {agregando && (
        <form onSubmit={(e) => void agregar(e)} className="tarjeta mb-3 space-y-2 p-3">
          <input className="input" autoFocus required maxLength={255} placeholder="Nombre de la fase (p. ej. Móvil, Base de datos…)" value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          <select className="input" value={herramientaId ?? ''} onChange={(e) => setHerramientaId(e.target.value ? Number(e.target.value) : null)} aria-label="Herramienta de la fase">
            <option value="">Herramienta (opcional)</option>
            {herramientas.map((h) => (
              <option key={h.id} value={h.id}>{h.nombre}</option>
            ))}
          </select>
          <p className="text-[11px] text-suave">
            {permisos.gestor ? 'Después podrás asignarla a una persona con sus fechas.' : 'Queda sin asignar: el coordinador recibe un aviso y la asigna a una persona con sus fechas.'}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setAgregando(false)}>Cancelar</button>
            <button type="submit" className="btn btn-primario" disabled={!titulo.trim() || acciones.crear.isPending}>Crear fase</button>
          </div>
        </form>
      )}

      <ul className="space-y-2">
        {fases.map((f) => {
          const sig = siguienteFase(f.estado)
          const esMia = f.responsable?.usuarioId === usuario?.id
          const puedeMover = permisos.gestor || esMia
          const puedeBorrar = permisos.gestor || (f.estado === 'PENDIENTE' && permisos.puedeDividir(rq))
          return (
            <li key={f.id} className="rounded-lg border border-borde p-3 text-[13px]">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-medium text-codigo">{f.codigo}</span>
                <span className="font-medium">{f.titulo}</span>
                {f.herramienta && <HerramientaChip herramienta={f.herramienta} compacto />}
                <span className="ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium text-white" style={{ background: COLOR_FASE[f.estado] }}>
                  {ETIQUETA_FASE[f.estado]}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-suave">
                <span className={f.responsable ? '' : 'font-medium text-aviso'}>{f.responsable ? f.responsable.nombre : 'Sin responsable: falta que el coordinador la asigne'}</span>
                {f.fechaInicio && <span>{fechaCorta(f.fechaInicio)} → {fechaCorta(f.fechaFin)}</span>}
                <span className="ml-auto flex items-center gap-1.5">
                  {permisos.puedeAsignar && f.estado !== 'FINALIZADO' && (
                    <button type="button" className="btn" onClick={() => setAsignando(f)}>{f.responsable ? 'Reasignar' : 'Asignar'}</button>
                  )}
                  {puedeMover && sig && (
                    <button type="button" className="btn btn-primario" disabled={acciones.mover.isPending} onClick={() => void mover(f, sig.destino)}>{sig.texto}</button>
                  )}
                  {permisos.gestor && f.estado === 'FINALIZADO' && (
                    <button type="button" className="btn" onClick={() => void mover(f, 'EN_DESARROLLO')}>Reabrir</button>
                  )}
                  {puedeBorrar && (
                    <button type="button" className="btn-icono" aria-label={`Eliminar ${f.codigo}`} onClick={() => void quitar(f)}>
                      <IcEliminar size={16} />
                    </button>
                  )}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      {asignando && <ModalAsignarFase fase={asignando} onCerrar={() => setAsignando(null)} />}
    </section>
  )
}
