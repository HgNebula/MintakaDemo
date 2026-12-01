import { useMemo } from 'react'
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef, type SortingState } from '@tanstack/react-table'
import { useActualizarRq, useClientes, useFlujo } from '../api/hooks'
import type { CamposEditables, Pagina, RqResumen } from '../api/tipos'
import { usePermisos } from '../ui/permisos'
import { IcClip, IcComentario, IcOrdenAsc, IcOrdenDesc } from '../ui/Iconos'
import { destinosPermitidos, fechaCorta } from '../ui/formato'
import { mensajeDeError, toast } from '../ui/toast'
import { Avatares } from './Avatares'
import { CeldaEditable } from './CeldaEditable'
import { ClienteChip } from './Chips'
import { MenuEstado } from './MenuEstado'
import { SelectorHerramientas } from './SelectorHerramientas'
import { useCambioEstado } from './useCambioEstado'

interface Props {
  datos: Pagina<RqResumen> | undefined
  cargando: boolean
  orden: string
  dir: 'asc' | 'desc'
  tamano: number
  onOrden: (orden: string, dir: 'asc' | 'desc') => void
  onPagina: (pagina: number) => void
  onTamano: (tamano: number) => void
  onAbrir: (id: number, pestana?: 'adjuntos' | 'comentarios') => void
}

/** Campos del backend por los que se puede ordenar (id de columna == clave del backend). */
const ORDENABLES = new Set(['codigo', 'titulo', 'cliente', 'estado', 'fechaInicio', 'fechaFin'])

export const TAMANOS_PAGINA = [15, 25, 50, 100]

export function TablaRqs({ datos, cargando, orden, dir, tamano, onOrden, onPagina, onTamano, onAbrir }: Props) {
  const permisos = usePermisos()
  const { data: flujo } = useFlujo()
  const { data: clientes = [] } = useClientes()
  const actualizar = useActualizarRq()
  const [pedirCambio, modalEstado] = useCambioEstado()

  async function guardar(rq: RqResumen, cambios: Partial<CamposEditables>) {
    const base: CamposEditables = {
      titulo: rq.titulo,
      clienteId: rq.cliente?.id ?? null,
      herramientaIds: rq.herramientas.map((h) => h.id),
      fechaInicio: rq.fechaInicio,
      fechaFin: rq.fechaFin,
    }
    try {
      await actualizar.mutateAsync({ ...base, ...cambios, id: rq.id, version: rq.version })
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  const columnas = useMemo<ColumnDef<RqResumen>[]>(
    () => [
      {
        id: 'codigo',
        header: 'Código',
        size: 118,
        cell: ({ row }) => (
          <button
            className="font-mono text-xs font-medium text-codigo hover:underline"
            onClick={(e) => {
              e.stopPropagation()
              onAbrir(row.original.id)
            }}
          >
            {row.original.codigo}
          </button>
        ),
      },
      {
        id: 'titulo',
        header: 'Título',
        size: 220,
        cell: ({ row }) => (
          <CeldaEditable
            tipo="texto"
            valor={row.original.titulo}
            deshabilitado={!permisos.puedeEditar(row.original)}
            onGuardar={(v) => void guardar(row.original, { titulo: v })}
          />
        ),
      },
      {
        id: 'cliente',
        header: 'Cliente',
        size: 170,
        cell: ({ row }) => (
          <CeldaEditable
            tipo="select"
            valor={row.original.cliente?.id ?? null}
            opciones={clientes}
            mostrar={<ClienteChip cliente={row.original.cliente} />}
            deshabilitado={!permisos.puedeEditar(row.original)}
            onGuardar={(v) => void guardar(row.original, { clienteId: v })}
          />
        ),
      },
      {
        id: 'solicitante',
        header: 'Solicitado por',
        size: 140,
        cell: ({ row }) => <span className="truncate text-sm" title={row.original.direccion ? `Dirección: ${row.original.direccion}` : undefined}>{row.original.creadoPor ?? '—'}</span>,
      },
      {
        id: 'herramientas',
        header: 'Herramientas',
        size: 150,
        cell: ({ row }) => (
          <SelectorHerramientas
            seleccion={row.original.herramientas.map((h) => h.id)}
            deshabilitado={!permisos.puedeEditar(row.original)}
            onCambiar={(ids) => void guardar(row.original, { herramientaIds: ids })}
          />
        ),
      },
      {
        id: 'responsables',
        header: 'Responsables',
        size: 100,
        cell: ({ row }) => <Avatares responsables={row.original.responsables} />,
      },
      {
        id: 'estado',
        header: 'Estado',
        size: 120,
        cell: ({ row }) => (
          <MenuEstado
            rq={row.original}
            destinos={destinosPermitidos(flujo, row.original.estado.id, permisos.rolesParaEstado(row.original))}
            onElegir={(d) => pedirCambio(row.original, d)}
          />
        ),
      },
      {
        id: 'fechaInicio',
        header: 'Inicio',
        size: 100,
        cell: ({ row }) => (
          <CeldaEditable
            tipo="fecha"
            valor={row.original.fechaInicio}
            mostrar={fechaCorta(row.original.fechaInicio)}
            deshabilitado={!permisos.puedeFechar}
            onGuardar={(v) => void guardar(row.original, { fechaInicio: v })}
          />
        ),
      },
      {
        id: 'fechaFin',
        header: 'Fin',
        size: 100,
        cell: ({ row }) => (
          <CeldaEditable
            tipo="fecha"
            valor={row.original.fechaFin}
            mostrar={fechaCorta(row.original.fechaFin)}
            deshabilitado={!permisos.puedeFechar}
            onGuardar={(v) => void guardar(row.original, { fechaFin: v })}
          />
        ),
      },
      {
        id: 'duracion',
        header: 'Duración',
        size: 80,
        cell: ({ row }) =>
          row.original.duracionDias === null ? (
            <span className="text-suave">—</span>
          ) : (
            <span className={row.original.enCurso ? 'font-medium text-aviso' : ''} title={row.original.enCurso ? 'En curso (hasta hoy)' : undefined}>
              {row.original.duracionDias} d
            </span>
          ),
      },
      {
        id: 'actividad',
        header: '',
        size: 100,
        cell: ({ row }) => (
          <span className="inline-flex items-center">
            <button
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-suave hover:bg-elevado hover:text-texto"
              title="Ver adjuntos"
              onClick={(e) => {
                e.stopPropagation()
                onAbrir(row.original.id, 'adjuntos')
              }}
            >
              <IcClip /> {row.original.adjuntos}
            </button>
            <button
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-suave hover:bg-elevado hover:text-texto"
              title="Ver comentarios"
              onClick={(e) => {
                e.stopPropagation()
                onAbrir(row.original.id, 'comentarios')
              }}
            >
              <IcComentario /> {row.original.comentarios}
            </button>
          </span>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clientes, flujo, permisos],
  )

  const sorting: SortingState = [{ id: orden, desc: dir === 'desc' }]
  const tabla = useReactTable({
    data: datos?.contenido ?? [],
    columns: columnas,
    getCoreRowModel: getCoreRowModel(),
    manualSorting: true,
    manualPagination: true,
    state: { sorting },
    getRowId: (r) => String(r.id),
  })

  function alternarOrden(id: string) {
    if (!ORDENABLES.has(id)) return
    onOrden(id, orden === id && dir === 'asc' ? 'desc' : 'asc')
  }

  const desde = datos && datos.totalElementos > 0 ? datos.pagina * datos.tamano + 1 : 0
  const hasta = datos ? datos.pagina * datos.tamano + datos.contenido.length : 0

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="tarjeta min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-tarjeta">
            {tabla.getHeaderGroups().map((g) => (
              <tr key={g.id}>
                {g.headers.map((h) => {
                  const ordenable = ORDENABLES.has(h.column.id)
                  const activo = orden === h.column.id
                  return (
                    <th
                      key={h.id}
                      style={{ width: h.getSize() }}
                      className={`border-b border-borde px-2.5 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-suave ${ordenable ? 'cursor-pointer select-none hover:text-texto' : ''}`}
                      onClick={() => alternarOrden(h.column.id)}
                      aria-sort={activo ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}
                    >
                      {flexRender(h.column.columnDef.header, h.getContext())}
                      {activo && (dir === 'asc' ? <IcOrdenAsc size={12} className="ml-1 inline text-primario" /> : <IcOrdenDesc size={12} className="ml-1 inline text-primario" />)}
                    </th>
                  )
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {tabla.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                className="cursor-pointer border-b border-borde/70 transition-colors hover:bg-primario/4"
                onClick={() => onAbrir(row.original.id)}
              >
                {row.getVisibleCells().map((c) => (
                  <td key={c.id} className="px-2.5 py-2 align-middle">
                    {flexRender(c.column.columnDef.cell, c.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {!cargando && datos?.contenido.length === 0 && (
              <tr>
                <td colSpan={columnas.length} className="px-3 py-12 text-center text-suave">
                  No hay requerimientos que coincidan con los filtros.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        {cargando && !datos && <p className="p-6 text-center text-suave">Cargando…</p>}
      </div>

      {datos && (
        <footer className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-borde bg-tarjeta/90 px-4 py-2 text-xs text-suave backdrop-blur">
          <span>
            Mostrando {desde}-{hasta} de {datos.totalElementos} requerimientos
          </span>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5">
              Filas
              <select className="input w-auto py-0.5" value={tamano} onChange={(e) => onTamano(Number(e.target.value))}>
                {TAMANOS_PAGINA.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn" disabled={datos.pagina === 0} onClick={() => onPagina(datos.pagina - 1)}>
              Anterior
            </button>
            <span>
              {datos.pagina + 1} de {Math.max(datos.totalPaginas, 1)}
            </span>
            <button className="btn" disabled={datos.pagina + 1 >= datos.totalPaginas} onClick={() => onPagina(datos.pagina + 1)}>
              Siguiente
            </button>
          </div>
        </footer>
      )}
      {modalEstado}
    </div>
  )
}
