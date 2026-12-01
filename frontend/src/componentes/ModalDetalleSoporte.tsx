import type { Soporte } from '../api/tipos'
import { duracion } from '../ui/fases'
import { Modal } from '../ui/Modal'
import { urlApi } from '../ui/rutas'
import { ClienteChip, HerramientaChip } from './Chips'
import { FotoUsuario } from './FotoUsuario'

const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es-EC', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Detalle completo de un soporte (solo lectura): qué pasó, quién, cuándo, cuánto tomó y la imagen del correo de cierre. */
export function ModalDetalleSoporte({ soporte: s, onCerrar }: { soporte: Soporte; onCerrar: () => void }) {
  return (
    <Modal titulo="Detalle del soporte" onCerrar={onCerrar} ancho="max-w-xl">
      <div className="space-y-4">
        <div>
          <p className="font-display text-lg font-bold leading-snug">{s.titulo}</p>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
            {s.enCurso ? (
              <span className={`rounded-full px-2 py-0.5 font-medium ${s.estancado ? 'bg-error text-white' : 'bg-error/15 text-error'}`}>
                {s.critico ? 'En curso · más de 1 día' : s.estancado ? 'Estancado · 8 h o más' : 'En curso'}
              </span>
            ) : (
              <span className="rounded-full bg-ok/15 px-2 py-0.5 font-medium text-ok">Cerrado</span>
            )}
            <span className="text-suave">{duracion(s.minutos)}{s.enCurso ? ' hasta ahora' : ''}</span>
          </p>
        </div>

        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-[13px]">
          <div>
            <dt className="etiqueta">Atendido por</dt>
            <dd className="flex items-center gap-2">
              <FotoUsuario usuarioId={s.usuarioId} nombre={s.usuario} tam={22} />
              {s.usuario}
            </dd>
          </div>
          <div>
            <dt className="etiqueta">Herramienta</dt>
            <dd>{s.herramienta ? <HerramientaChip herramienta={s.herramienta} /> : <span className="text-suave">—</span>}</dd>
          </div>
          <div>
            <dt className="etiqueta">Cliente / cuenta</dt>
            <dd>{s.cliente ? <ClienteChip cliente={s.cliente} /> : <span className="text-suave">—</span>}</dd>
          </div>
          <div>
            <dt className="etiqueta">Duración</dt>
            <dd>{duracion(s.minutos)}</dd>
          </div>
          <div>
            <dt className="etiqueta">Inicio</dt>
            <dd>{fechaHora(s.inicio)}</dd>
          </div>
          <div>
            <dt className="etiqueta">Cierre</dt>
            <dd>{s.cierre ? fechaHora(s.cierre) : <span className="text-suave">Sigue abierto</span>}</dd>
          </div>
        </dl>

        <div>
          <p className="etiqueta">Nota</p>
          {s.nota ? <p className="whitespace-pre-wrap rounded-lg bg-elevado px-3 py-2 text-[13px]">{s.nota}</p> : <p className="text-[13px] text-suave">Sin nota.</p>}
        </div>

        <div>
          <p className="etiqueta">Imagen del correo de cierre</p>
          {s.evidenciaUrl ? (
            <a href={urlApi(s.evidenciaUrl)} target="_blank" rel="noreferrer" title="Abrir en tamaño completo">
              <img src={urlApi(s.evidenciaUrl)} alt="Correo que concluye el soporte" className="max-h-72 w-full rounded-lg border border-borde object-contain" />
            </a>
          ) : (
            <p className="text-[13px] text-suave">{s.enCurso ? 'Aún no tiene: se exige para poder cerrarlo.' : 'No se adjuntó imagen (se registró ya terminado).'}</p>
          )}
        </div>

        <div className="flex justify-end pt-1">
          <button className="btn" onClick={onCerrar}>
            Cerrar
          </button>
        </div>
      </div>
    </Modal>
  )
}
