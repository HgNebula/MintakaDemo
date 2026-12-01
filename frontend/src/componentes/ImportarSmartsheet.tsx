import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/cliente'
import { mensajeDeError, toast } from '../ui/toast'
import { PanelRq } from './PanelRq'

interface Informe {
  aplicado: boolean
  filas: number
  nuevos: number
  actualizados: number
  sinCambios: number
  detalleCambios: string[]
  /** Qué cambia en cada RQ existente (antes → después) y su id para abrirlo. */
  cambios: { codigo: string; id: number; cambios: { campo: string; antes: string; despues: string }[] }[]
  /** RQs que se crearán (todavía no existen, por eso no se pueden abrir). */
  nuevosDetalle: { codigo: string; titulo: string; estado: string }[]
  omitidos: number
  papelera: number
  comentarios: number
  porEstado: Record<string, number>
  contador: number
  clientesNuevos: string[]
  personasCreadas: string[]
  /** Quienes figuran en «Solicitado por» y no existían: se crean desactivados para que el RQ muestre su nombre. */
  solicitantesCreados: string[]
  cierresAdministrativos: number
  pendientesViejos: string[]
  avisos: string[]
}

type Cancelados = 'papelera' | 'omitir'

/**
 * Sincroniza los RQs con la hoja de Smartsheet: el administrador sube el CSV que exporta (Archivo → Exportar → CSV) y la plataforma
 * crea lo nuevo y actualiza lo que cambió (estado, fechas, responsables, cliente…) sin tocar lo escrito aquí (especificación, checklist,
 * comentarios, fases, soportes). Primero «Revisar» (no guarda nada, muestra qué cambiaría) y luego «Aplicar».
 */
export function ImportarSmartsheet() {
  const qc = useQueryClient()
  const [archivo, setArchivo] = useState<File | null>(null)
  const [cancelados, setCancelados] = useState<Cancelados>('papelera')
  const [informe, setInforme] = useState<Informe | null>(null)
  const [revisadoDe, setRevisadoDe] = useState<string | null>(null)
  const [viendo, setViendo] = useState<number | null>(null) // RQ abierto para mirarlo sin perder la revisión

  const clave = (f: File | null) => (f ? `${f.name}|${f.size}|${f.lastModified}|${cancelados}` : null)
  const enviar = useMutation({
    mutationFn: ({ aplicar }: { aplicar: boolean }) => {
      const form = new FormData()
      form.append('archivo', archivo as File)
      form.append('aplicar', aplicar ? '1' : '0')
      form.append('cancelados', cancelados)
      return api<Informe>('/api/importaciones/smartsheet', { form })
    },
    onSuccess: (r, { aplicar }) => {
      setInforme(r)
      if (aplicar) {
        setRevisadoDe(null)
        void qc.invalidateQueries() // RQs, indicadores, catálogos, usuarios… todo puede haber cambiado
        toast.ok(`Sincronizado: ${r.nuevos} nuevos y ${r.actualizados} actualizados`)
      } else {
        setRevisadoDe(clave(archivo))
      }
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  })

  const puedeAplicar = !!archivo && revisadoDe === clave(archivo) && informe !== null && !informe.aplicado && !enviar.isPending
  const hayCambios = informe !== null && informe.nuevos + informe.actualizados > 0

  return (
    <section className="tarjeta mb-6 p-5">
      <h2 className="mb-1 font-display text-lg font-bold">Sincronizar con Smartsheet</h2>
      <p className="mb-4 text-xs text-suave">
        Exporta la hoja desde Smartsheet (<b>Archivo → Exportar</b>) y sube aquí el <b>Excel (.xlsx) tal como lo baja</b>, sin abrirlo ni convertirlo; el nombre del archivo da igual. También sirve un CSV. Se crean los RQs nuevos y se actualizan los que cambiaron
        (estado, fechas, responsables, cliente, herramientas); lo escrito en la plataforma (especificación, checklist, comentarios, fases y soportes) no se toca. Nunca se
        borra ningún RQ.
      </p>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <label className="etiqueta" htmlFor="smart-archivo">Archivo de Smartsheet (.xlsx o .csv)</label>
          <input
            id="smart-archivo"
            type="file"
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="input"
            onChange={(e) => {
              setArchivo(e.target.files?.[0] ?? null)
              setInforme(null)
              setRevisadoDe(null)
            }}
          />
        </div>
        <div>
          <label className="etiqueta" htmlFor="smart-cancelados">Los «Cancelado» van a…</label>
          <select
            id="smart-cancelados"
            className="input"
            value={cancelados}
            onChange={(e) => {
              setCancelados(e.target.value as Cancelados)
              setRevisadoDe(null)
            }}
          >
            <option value="papelera">La papelera (se pueden restaurar)</option>
            <option value="omitir">No se importan</option>
          </select>
        </div>
        <button className="btn" disabled={!archivo || enviar.isPending} onClick={() => enviar.mutate({ aplicar: false })}>
          {enviar.isPending && !enviar.variables?.aplicar ? 'Revisando…' : 'Revisar cambios'}
        </button>
        <button
          className="btn btn-primario"
          disabled={!puedeAplicar || !hayCambios}
          title={!revisadoDe ? 'Primero revisa los cambios' : !hayCambios ? 'No hay nada que aplicar' : undefined}
          onClick={() => {
            if (window.confirm(`Se crearán ${informe?.nuevos ?? 0} RQs y se actualizarán ${informe?.actualizados ?? 0}. ¿Aplicar los cambios?`)) enviar.mutate({ aplicar: true })
          }}
        >
          {enviar.isPending && enviar.variables?.aplicar ? 'Aplicando…' : 'Aplicar cambios'}
        </button>
      </div>

      {informe && (
        <div className="mt-5 space-y-4">
          <p
            role="status"
            className={`rounded-lg border px-3 py-2 text-sm ${informe.aplicado ? 'border-ok/40 bg-ok/10 text-ok' : 'border-aviso/50 bg-aviso/10'}`}
          >
            {informe.aplicado ? 'Listo: los cambios ya están guardados.' : 'Esto es una revisión: todavía no se guardó nada. Si está bien, pulsa «Aplicar cambios».'}
          </p>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Dato etiqueta="Filas del archivo" valor={informe.filas} />
            <Dato etiqueta="RQs nuevos" valor={informe.nuevos} tono={informe.nuevos > 0 ? 'ok' : undefined} />
            <Dato etiqueta="Actualizados" valor={informe.actualizados} tono={informe.actualizados > 0 ? 'ok' : undefined} />
            <Dato etiqueta="Sin cambios" valor={informe.sinCambios} />
            <Dato etiqueta="A la papelera" valor={informe.papelera} />
          </div>

          {informe.cambios.length > 0 && (
            <details className="rounded-lg border border-borde" open={informe.cambios.length <= 12}>
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">Qué cambia en los RQs existentes ({informe.cambios.length})</summary>
              <ul className="max-h-80 divide-y divide-borde overflow-y-auto border-t border-borde text-[13px]">
                {informe.cambios.map((r) => (
                  <li key={r.codigo} className="px-3 py-2">
                    <button
                      type="button"
                      className="font-mono text-xs font-medium text-codigo underline decoration-dotted underline-offset-2 hover:text-primario"
                      title="Abrir este RQ para ver cómo está ahora (la revisión se conserva)"
                      onClick={() => setViendo(r.id)}
                    >
                      {r.codigo}
                    </button>
                    <ul className="mt-1 space-y-0.5 text-xs text-suave">
                      {r.cambios.map((x) => (
                        <li key={x.campo}>
                          <b className="font-medium text-texto">{x.campo}:</b> {x.antes} <span aria-label="pasa a">→</span> <span className="text-texto">{x.despues}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {informe.nuevosDetalle.length > 0 && (
            <details className="rounded-lg border border-borde" open={informe.nuevosDetalle.length <= 8}>
              <summary className="cursor-pointer px-3 py-2 text-sm font-medium">RQs nuevos que se crearán ({informe.nuevosDetalle.length})</summary>
              <ul className="max-h-60 divide-y divide-borde overflow-y-auto border-t border-borde text-xs">
                {informe.nuevosDetalle.map((n) => (
                  <li key={n.codigo} className="flex items-baseline gap-2 px-3 py-1.5">
                    <span className="font-mono font-medium text-codigo">{n.codigo}</span>
                    <span className="min-w-0 flex-1 truncate">{n.titulo}</span>
                    <span className="shrink-0 text-suave">{n.estado}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <Lista titulo="Clientes nuevos que se crean" filas={informe.clientesNuevos} />
          <Lista titulo="Personas que no existían: se crean DESACTIVADAS (sin acceso, solo para el historial)" filas={informe.personasCreadas} />
          <Lista titulo="Solicitantes («Solicitado por») que no existían: se crean DESACTIVADOS para que el RQ muestre su nombre" filas={informe.solicitantesCreados} />
          {informe.cierresAdministrativos > 0 && (
            <p className="text-xs text-suave">
              {informe.cierresAdministrativos} RQs figuran Terminados en la hoja sin responsable ni fechas: se importan como «cierre administrativo», sin inventar fecha de entrega.
            </p>
          )}
          {informe.pendientesViejos.length > 0 && (
            <p className="text-xs text-suave">
              <b>{informe.pendientesViejos.length} Pendientes sin responsable con más de 90 días</b> (revisa en Smartsheet si siguen vigentes o se cancelan):{' '}
              {informe.pendientesViejos.slice(0, 15).join(', ')}
              {informe.pendientesViejos.length > 15 ? '…' : ''}
            </p>
          )}
          <Lista titulo="Avisos" filas={informe.avisos} />
          <p className="text-xs text-suave">
            Por estado: {Object.entries(informe.porEstado).map(([e, n]) => `${e.replace('_', ' ').toLowerCase()} ${n}`).join(' · ')} · el siguiente RQ nuevo será el {informe.contador + 1}.
          </p>
        </div>
      )}
      {viendo !== null && <PanelRq key={viendo} id={viendo} onCerrar={() => setViendo(null)} />}
    </section>
  )
}

function Dato({ etiqueta, valor, tono }: { etiqueta: string; valor: number; tono?: 'ok' }) {
  return (
    <div className="rounded-lg border border-borde p-3">
      <p className="text-[11px] text-suave">{etiqueta}</p>
      <p className={`font-display text-xl font-bold ${tono === 'ok' ? 'text-ok' : ''}`}>{valor}</p>
    </div>
  )
}

function Lista({ titulo, filas }: { titulo: string; filas: string[] }) {
  if (filas.length === 0) return null
  return (
    <details className="rounded-lg border border-borde" open={filas.length <= 6}>
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
        {titulo} ({filas.length})
      </summary>
      <ul className="max-h-48 divide-y divide-borde overflow-y-auto border-t border-borde text-xs">
        {filas.map((f) => (
          <li key={f} className="px-3 py-1.5">{f}</li>
        ))}
      </ul>
    </details>
  )
}
