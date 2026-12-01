import { useMemo } from 'react'
import type { RqResumen, Usuario } from '../api/tipos'
import { useAuth } from '../auth/AuthContext'

/**
 * Quién puede hacer qué con un RQ. ESPEJO de php/api/src/Permisos.php (el servidor es quien manda: esto solo decide qué se muestra
 * y qué se desactiva para no ofrecer acciones que el servidor rechazaría). Si cambias una regla, cámbiala en los dos.
 *
 *  - ADMIN / COORDINADOR ("gestores"): ven y atienden todos los RQs; solo ellos asignan responsables y fijan las fechas de inicio y fin.
 *  - ANALISTA y COMERCIAL: suben RQs y editan los SUYOS mientras estén en el estado inicial (Pendiente); después, solo ver y comentar.
 *    No adjuntan archivos: documentan el RQ en la plataforma (Especificación y Notas).
 *  - DESARROLLADOR: ve todos los RQs, pero solo atiende (estado, checklist) y edita los que tiene asignados.
 *  - Comentar y las notas/documentos están abiertos a todos los roles.
 */
export type RqParaPermisos = Pick<RqResumen, 'estado' | 'responsables'> & { creadoPorId?: number }

export interface Permisos {
  roles: string[]
  /** Administrador o coordinador. */
  gestor: boolean
  /** Subir RQs nuevos. */
  puedeCrear: boolean
  /** Asignar responsables (coordinador/administrador). */
  puedeAsignar: boolean
  /** Fijar o cambiar las fechas de inicio y de fin (coordinador/administrador). */
  puedeFechar: boolean
  /** Administración de usuarios (administrador y coordinador; el coordinador no toca administradores). */
  puedeAdministrarUsuarios: boolean
  /** Adjuntar archivos a un RQ (coordinador, administrador y desarrolladores; los analistas y el comercial documentan en la plataforma). */
  puedeAdjuntar: boolean
  /** Eliminar RQs sin pedir permiso (administrador y coordinador). */
  puedeEliminarDirecto: boolean
  /** Solicitar la eliminación de un RQ: solo quien está asignado a él (los gestores lo eliminan directamente). */
  puedeSolicitarEliminar: (rq: RqParaPermisos) => boolean
  /** Registrar soportes propios (desarrollador, coordinador, administrador). */
  puedeSoportes: boolean
  /** Proponer o ajustar fases de este RQ: el coordinador o quien lo atiende. */
  puedeDividir: (rq: RqParaPermisos) => boolean
  /** Editar datos, especificación, portada, imágenes y adjuntos de este RQ. */
  puedeEditar: (rq: RqParaPermisos) => boolean
  /** Cambiar el estado y llevar el checklist de este RQ. */
  puedeAtender: (rq: RqParaPermisos) => boolean
  /** Roles con los que se consulta la matriz de transiciones para este RQ (vacío = no puede mover su estado). */
  rolesParaEstado: (rq: RqParaPermisos) => string[]
}

export function permisosDe(usuario: Usuario | null): Permisos {
  const roles = usuario?.roles ?? []
  const tiene = (...r: string[]) => r.some((x) => roles.includes(x))
  const gestor = tiene('ADMIN', 'COORDINADOR')
  const esResponsable = (rq: RqParaPermisos) => rq.responsables.some((r) => r.usuarioId === usuario?.id)
  const puedeAtender = (rq: RqParaPermisos) => gestor || (tiene('DESARROLLADOR') && esResponsable(rq))
  return {
    roles,
    gestor,
    puedeCrear: tiene('ADMIN', 'ANALISTA', 'COMERCIAL'),
    puedeAsignar: gestor,
    puedeFechar: gestor,
    puedeEliminarDirecto: gestor,
    puedeSolicitarEliminar: (rq) => !gestor && esResponsable(rq),
    puedeAdjuntar: tiene('ADMIN', 'COORDINADOR', 'DESARROLLADOR'),
    puedeSoportes: tiene('ADMIN', 'COORDINADOR', 'DESARROLLADOR'),
    puedeDividir: (rq) => puedeAtender(rq),
    puedeAdministrarUsuarios: gestor,
    puedeEditar: (rq) =>
      gestor || (tiene('ANALISTA', 'COMERCIAL') && rq.creadoPorId === usuario?.id && rq.estado.esInicial) || (tiene('DESARROLLADOR') && esResponsable(rq)),
    puedeAtender,
    rolesParaEstado: (rq) => (puedeAtender(rq) ? roles : []),
  }
}

export function usePermisos(): Permisos {
  const { usuario } = useAuth()
  return useMemo(() => permisosDe(usuario), [usuario])
}
