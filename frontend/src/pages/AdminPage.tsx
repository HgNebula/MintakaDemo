import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/cliente'
import { useClientes, useHerramientas } from '../api/hooks'
import type { ItemCatalogo, Usuario } from '../api/tipos'
import { useAuth } from '../auth/AuthContext'
import { ImportarSmartsheet } from '../componentes/ImportarSmartsheet'
import { ModalClave } from '../componentes/ModalClave'
import { ModalUsuario } from '../componentes/ModalUsuario'
import { usePublicarVista } from '../componentes/Presencia'
import { SolicitudesAdmin } from '../componentes/SolicitudesAdmin'
import { mensajeDeError, toast } from '../ui/toast'

export function AdminPage() {
  const { puede } = useAuth()
  usePublicarVista('admin')
  const verCatalogos = puede('ADMIN', 'ANALISTA', 'COMERCIAL') // el servidor solo deja crear clientes/herramientas a ellos
  return (
    <div className="h-full overflow-y-auto p-6">
      <h1 className="mb-6 font-display text-2xl font-extrabold tracking-tight">Administración</h1>
      {puede('ADMIN', 'COORDINADOR') && <SolicitudesAdmin />}
      {puede('ADMIN') && <ImportarSmartsheet />}
      <div className={`grid gap-6 ${verCatalogos ? 'xl:grid-cols-[2fr_1fr]' : ''}`}>
        <UsuariosAdmin />
        {verCatalogos && (
          <div className="space-y-6">
            <CatalogoAdmin titulo="Clientes" ruta="clientes" clave="clientes" usar={useClientes} />
            <CatalogoAdmin titulo="Herramientas" ruta="herramientas" clave="herramientas" usar={useHerramientas} />
          </div>
        )}
      </div>
    </div>
  )
}

const AYUDA_ROLES: [string, string][] = [
  ['ADMIN', 'todo: usuarios, eliminación de RQs, papelera y catálogos.'],
  ['ANALISTA', 'sube RQs y los edita mientras estén Pendientes; después solo los ve y comenta.'],
  ['COMERCIAL', 'manda hacer los RQs: mismos permisos que el analista (sube y edita los suyos mientras estén Pendientes). No asigna ni fija fechas.'],
  ['COORDINADOR', 'asigna los RQs, fija inicio y fin, confirma como Terminado, a los desarrolladores, los atiende todos y da de alta usuarios (nunca administradores).'],
  ['DESARROLLADOR', 've todos los RQs, pero solo atiende (estado, checklist, especificación, adjuntos) los que le asignaron.'],
]

function UsuariosAdmin() {
  const qc = useQueryClient()
  const { puede, usuario: yo } = useAuth()
  const esAdmin = puede('ADMIN')
  const { data: usuarios = [] } = useQuery({ queryKey: ['usuarios-todos'], queryFn: () => api<Usuario[]>('/api/usuarios?soloActivos=false') })
  const { data: roles = [] } = useQuery({ queryKey: ['roles'], queryFn: () => api<string[]>('/api/usuarios/roles'), staleTime: Infinity })
  const [correo, setCorreo] = useState('')
  const [nombre, setNombre] = useState('')
  const [rolNuevo, setRolNuevo] = useState('ANALISTA')
  const [claveDe, setClaveDe] = useState<Usuario | null>(null)
  const [editando, setEditando] = useState<Usuario | null>(null)
  const [claveNueva, setClaveNueva] = useState('')

  const refrescar = () => {
    void qc.invalidateQueries({ queryKey: ['usuarios-todos'] })
    void qc.invalidateQueries({ queryKey: ['usuarios'] })
  }
  const actualizar = useMutation({
    mutationFn: ({ id, ...cambios }: { id: number; activo?: boolean; roles?: string[] }) =>
      api<Usuario>(`/api/usuarios/${id}`, { method: 'PUT', body: cambios }),
    onSuccess: refrescar,
    onError: (e) => toast.error(mensajeDeError(e)),
  })
  const eliminar = useMutation({
    mutationFn: (id: number) => api<void>(`/api/usuarios/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      refrescar()
      toast.ok('Usuario eliminado')
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  })
  const crear = useMutation({
    mutationFn: () => api<Usuario>('/api/usuarios', { body: { correo: correo.trim(), nombre: nombre.trim(), roles: [rolNuevo], clave: claveNueva || undefined } }),
    onSuccess: () => {
      setCorreo('')
      setNombre('')
      setClaveNueva('')
      refrescar()
      toast.ok('Usuario creado')
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  })

  /** El coordinador no puede dar el rol ADMIN ni tocar a un administrador (el servidor también lo impide). */
  const bloqueado = (u: Usuario, rol?: string) => !esAdmin && (u.roles.includes('ADMIN') || rol === 'ADMIN')

  function alternarRol(u: Usuario, rol: string) {
    const nuevos = u.roles.includes(rol) ? u.roles.filter((r) => r !== rol) : [...u.roles, rol]
    if (nuevos.length === 0) return toast.error('El usuario debe tener al menos un rol')
    actualizar.mutate({ id: u.id, roles: nuevos })
  }

  return (
    <section className="tarjeta p-5">
      <h2 className="mb-1 font-display text-lg font-bold">Usuarios y roles</h2>
      <p className="mb-4 text-xs text-suave">
        Da de alta a cada persona con un usuario, una contraseña y su rol, y pásale esas credenciales: solo entran quienes estén aquí. Los cambios de rol se aplican al instante.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-borde text-xs uppercase tracking-wide text-suave">
              <th className="py-2 pr-3">Usuario</th>
              {roles.map((r) => <th key={r} className="px-2 py-2 text-center">{r}</th>)}
              <th className="px-2 py-2 text-center">Contraseña</th>
              <th className="px-2 py-2 text-center">Activo</th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id} className={`border-b border-borde/60 ${u.activo ? '' : 'opacity-50'}`}>
                <td className="py-2 pr-3">
                  <p className="font-medium">{u.nombre}</p>
                  <p className="font-mono text-xs text-suave">{u.correo}</p>
                  <button
                    type="button"
                    className="mt-0.5 text-xs text-primario underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
                    aria-label={`Editar a ${u.nombre}`}
                    disabled={bloqueado(u)}
                    title={bloqueado(u) ? 'Solo un administrador puede editar a otro administrador' : 'Cambiar el nombre o el usuario'}
                    onClick={() => setEditando(u)}
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    className="ml-3 mt-0.5 text-xs text-error underline disabled:cursor-not-allowed disabled:opacity-50 disabled:no-underline"
                    aria-label={`Eliminar a ${u.nombre}`}
                    disabled={bloqueado(u) || u.id === yo?.id}
                    title={u.id === yo?.id ? 'No puedes eliminarte a ti mismo' : 'Eliminar (solo si nunca tuvo actividad; si no, desactívalo)'}
                    onClick={() => {
                      if (window.confirm(`¿Eliminar a ${u.nombre} (${u.correo})? Esto no se puede deshacer. Si ya tiene actividad no se podrá eliminar y tendrás que desactivarlo.`)) eliminar.mutate(u.id)
                    }}
                  >
                    Eliminar
                  </button>
                </td>
                {roles.map((r) => (
                  <td key={r} className="px-2 text-center">
                    <input
                      type="checkbox"
                      className="accent-primario"
                      aria-label={`${u.nombre}: ${r}`}
                      checked={u.roles.includes(r)}
                      disabled={bloqueado(u, r)}
                      title={bloqueado(u, r) ? 'Solo un administrador puede cambiar esto' : undefined}
                      onChange={() => alternarRol(u, r)}
                    />
                  </td>
                ))}
                <td className="px-2 text-center">
                  <button
                    type="button"
                    className="btn px-2 py-0.5 text-xs"
                    aria-label={`Contraseña de ${u.nombre}`}
                    disabled={bloqueado(u)}
                    title={u.conClave ? 'Tiene contraseña personal' : 'Sin contraseña: todavía no puede entrar'}
                    onClick={() => setClaveDe(u)}
                  >
                    <span className={`mr-1 inline-block h-2 w-2 rounded-full ${u.conClave ? 'bg-ok' : 'bg-borde'}`} />
                    {u.conClave ? 'Cambiar' : 'Asignar'}
                  </button>
                </td>
                <td className="px-2 text-center">
                  <input
                    type="checkbox"
                    className="accent-primario"
                    aria-label={`${u.nombre}: activo`}
                    checked={u.activo}
                    disabled={bloqueado(u)}
                    onChange={() => actualizar.mutate({ id: u.id, activo: !u.activo })}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form
        className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.2fr_1fr_auto_auto]"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          crear.mutate()
        }}
      >
        <input
          className="input font-mono"
          required
          aria-label="Usuario"
          placeholder="usuario"
          autoComplete="off"
          autoCapitalize="none"
          minLength={3}
          maxLength={100}
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
        />
        <input className="input" required aria-label="Nombre completo" placeholder="Nombre completo" maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <input
          className="input font-mono"
          aria-label="Contraseña inicial"
          placeholder="Contraseña (6+)"
          autoComplete="new-password"
          minLength={6}
          maxLength={72}
          value={claveNueva}
          onChange={(e) => setClaveNueva(e.target.value)}
        />
        <select className="input" aria-label="Rol inicial" value={rolNuevo} onChange={(e) => setRolNuevo(e.target.value)}>
          {roles.filter((r) => esAdmin || r !== 'ADMIN').map((r) => <option key={r}>{r}</option>)}
        </select>
        <button className="btn btn-primario" disabled={crear.isPending}>Crear usuario</button>
      </form>
      {editando && (
        <ModalUsuario
          usuario={editando}
          onCerrar={() => setEditando(null)}
          onHecho={() => {
            setEditando(null)
            refrescar()
          }}
        />
      )}
      {claveDe && (
        <ModalClave
          usuario={claveDe}
          onCerrar={() => setClaveDe(null)}
          onHecho={() => {
            setClaveDe(null)
            refrescar()
          }}
        />
      )}
      <dl className="mt-5 space-y-1 border-t border-borde pt-4 text-xs text-suave">
        {AYUDA_ROLES.map(([rol, texto]) => (
          <div key={rol} className="flex gap-2">
            <dt className="w-28 shrink-0 font-semibold text-texto">{rol}</dt>
            <dd>{texto}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function CatalogoAdmin({
  titulo,
  ruta,
  clave,
  usar,
}: {
  titulo: string
  ruta: string
  clave: string
  usar: () => { data: ItemCatalogo[] | undefined }
}) {
  const qc = useQueryClient()
  const { data: items = [] } = usar()
  const [nombre, setNombre] = useState('')
  const crear = useMutation({
    mutationFn: () => api<ItemCatalogo>(`/api/${ruta}`, { body: { nombre } }),
    onSuccess: () => {
      setNombre('')
      void qc.invalidateQueries({ queryKey: [clave] })
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  })

  return (
    <section className="tarjeta p-5">
      <h2 className="mb-3 font-display text-lg font-bold">{titulo}</h2>
      <ul className="mb-3 max-h-56 divide-y divide-borde/60 overflow-y-auto text-[13px]">
        {items.map((i) => <li key={i.id} className="py-1.5">{i.nombre}</li>)}
        {items.length === 0 && <li className="py-2 text-suave">Sin registros</li>}
      </ul>
      <form
        className="flex gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          if (nombre.trim()) crear.mutate()
        }}
      >
        <input className="input" placeholder={`Nuevo en ${titulo.toLowerCase()}…`} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <button className="btn" disabled={crear.isPending || !nombre.trim()}>Agregar</button>
      </form>
    </section>
  )
}
