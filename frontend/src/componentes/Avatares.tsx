import type { Responsable } from '../api/tipos'
import { FotoUsuario } from './FotoUsuario'

export function Avatar({ nombre, usuarioId, tam = 24 }: { nombre: string; usuarioId?: number; tam?: number }) {
  return <FotoUsuario nombre={nombre} usuarioId={usuarioId} tam={tam} className="border-2 border-tarjeta" />
}

export function Avatares({ responsables, max = 3 }: { responsables: Responsable[]; max?: number }) {
  if (responsables.length === 0) return <span className="text-suave">—</span>
  const visibles = responsables.slice(0, max)
  const resto = responsables.length - visibles.length
  return (
    <div className="flex items-center -space-x-1.5" title={responsables.map((r) => r.nombre).join(', ')}>
      {visibles.map((r) => (
        <Avatar key={r.usuarioId} nombre={r.nombre} usuarioId={r.usuarioId} />
      ))}
      {resto > 0 && (
        <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-tarjeta bg-elevado text-[10px] font-medium text-suave">
          +{resto}
        </span>
      )}
    </div>
  )
}
