import { useState, type FormEvent } from 'react'
import { useClientes, useCrearRq } from '../api/hooks'
import { ApiError } from '../api/cliente'
import { Modal } from '../ui/Modal'
import { usePermisos } from '../ui/permisos'
import { mensajeDeError, toast } from '../ui/toast'
import { SelectorHerramientas } from './SelectorHerramientas'
import { SelectorResponsables } from './SelectorResponsables'

interface Props {
  onCerrar: () => void
  onCreado: (id: number) => void
  /** Fecha de inicio sugerida (ej. el día donde se hizo clic en el calendario). */
  inicioInicial?: string
}

export function NuevoRqModal({ onCerrar, onCreado, inicioInicial }: Props) {
  const { data: clientes = [] } = useClientes()
  const crear = useCrearRq()
  const permisos = usePermisos()
  const [titulo, setTitulo] = useState('')
  const [clienteId, setClienteId] = useState<number | null>(null)
  const [herramientaIds, setHerramientaIds] = useState<number[]>([])
  const [fechaInicio, setFechaInicio] = useState(() => (permisos.puedeFechar ? inicioInicial ?? '' : ''))
  const [fechaFin, setFechaFin] = useState('')
  const [responsables, setResponsables] = useState<number[]>([])
  const [codigo, setCodigo] = useState('')
  const [errores, setErrores] = useState<Record<string, string>>({})

  const fechasInvalidas = !!fechaInicio && !!fechaFin && fechaFin < fechaInicio

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setErrores({})
    if (fechasInvalidas) {
      setErrores({ fechaFin: 'La fecha fin no puede ser anterior al inicio' })
      return
    }
    let creado
    try {
      creado = await crear.mutateAsync({
        titulo: titulo.trim(),
        clienteId,
        herramientaIds,
        fechaInicio: permisos.puedeFechar ? fechaInicio || null : null,
        fechaFin: permisos.puedeFechar ? fechaFin || null : null,
        responsableIds: permisos.puedeAsignar ? responsables : [],
        codigo: codigo.trim() || undefined,
      })
    } catch (err) {
      if (err instanceof ApiError && err.campos) setErrores(err.campos)
      else toast.error(mensajeDeError(err))
      return
    }

    toast.ok(`${creado.rq.codigo} creado`)
    onCreado(creado.rq.id)
  }

  const ocupado = crear.isPending

  return (
    <Modal titulo="Nuevo requerimiento" onCerrar={onCerrar} ancho="max-w-2xl">
      <form onSubmit={(e) => void enviar(e)} className="space-y-4">
        <div>
          <label className="etiqueta" htmlFor="nuevo-titulo">Título *</label>
          <input id="nuevo-titulo" className="input" autoFocus required maxLength={255} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          {errores.titulo && <p className="mt-1 text-xs text-error">{errores.titulo}</p>}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="etiqueta" htmlFor="nuevo-cliente">Cliente</label>
            <select id="nuevo-cliente" className="input" value={clienteId ?? ''} onChange={(e) => setClienteId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">—</option>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
          </div>
          <div className="row-span-3">
            <p className="etiqueta">Herramientas / repositorios</p>
            <SelectorHerramientas modo="casillas" seleccion={herramientaIds} onCambiar={setHerramientaIds} />
          </div>
          {permisos.puedeFechar && <div>
            <label className="etiqueta" htmlFor="nuevo-inicio">Fecha de inicio</label>
            <input id="nuevo-inicio" type="date" className="input" value={fechaInicio} onChange={(e) => setFechaInicio(e.target.value)} />
          </div>}
          {permisos.puedeFechar && <div>
            <label className="etiqueta" htmlFor="nuevo-fin">Fecha de finalización <span className="normal-case text-suave/80">(opcional)</span></label>
            <input id="nuevo-fin" type="date" className="input" min={fechaInicio || undefined} value={fechaFin} onChange={(e) => setFechaFin(e.target.value)} aria-invalid={fechasInvalidas} />
            {(fechasInvalidas || errores.fechaFin) && <p className="mt-1 text-xs text-error">{errores.fechaFin ?? 'La fecha fin no puede ser anterior al inicio'}</p>}
          </div>}
        </div>

        {permisos.puedeAsignar ? (
          <div>
            <p className="etiqueta">Responsables</p>
            <SelectorResponsables seleccion={responsables} onCambiar={setResponsables} />
          </div>
        ) : (
          <p className="rounded-lg border border-dashed border-borde px-3 py-2 text-xs text-suave">
            El coordinador de desarrollo asignará responsables y fechas cuando revise el RQ (le llegará un aviso). La fecha de registro se guarda sola.
          </p>
        )}

        <p className="rounded-lg border border-dashed border-borde px-3 py-2 text-xs text-suave">
          Al crear el RQ se abre su ficha: ahí describes el problema o la necesidad en la <b>Especificación</b> y en las <b>Notas</b> (texto, tablas, imágenes…). No hace falta adjuntar PDF ni Excel.
        </p>

        <details className="text-sm">
          <summary className="cursor-pointer text-suave hover:text-texto">Opciones avanzadas</summary>
          <div className="mt-2 max-w-xs">
            <label className="etiqueta" htmlFor="nuevo-codigo">Código manual (para importar de Smartsheet)</label>
            <input
              id="nuevo-codigo"
              className="input font-mono"
              placeholder="Automático: RQEC…"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.toUpperCase())}
            />
            {errores.codigo && <p className="mt-1 text-xs text-error">{errores.codigo}</p>}
          </div>
        </details>

        <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex items-center justify-end gap-2 border-t border-borde bg-tarjeta px-5 py-3">
          <button type="button" className="btn" onClick={onCerrar} disabled={ocupado}>Cancelar</button>
          <button type="submit" className="btn btn-primario" disabled={ocupado || !titulo.trim() || fechasInvalidas}>
            {ocupado ? 'Creando…' : 'Crear RQ'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
