import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { api } from '../api/cliente'
import type { Usuario } from '../api/tipos'
import { Modal } from '../ui/Modal'
import { mensajeDeError, toast } from '../ui/toast'

/** Editar el nombre y el usuario (con el que entra) de una persona ya creada. Los roles y «activo» se cambian en la tabla. */
export function ModalUsuario({ usuario, onCerrar, onHecho }: { usuario: Usuario; onCerrar: () => void; onHecho: () => void }) {
  const [nombre, setNombre] = useState(usuario.nombre)
  const [login, setLogin] = useState(usuario.correo)
  const guardar = useMutation({
    mutationFn: () => api<Usuario>(`/api/usuarios/${usuario.id}`, { method: 'PUT', body: { nombre: nombre.trim(), correo: login.trim() } }),
    onSuccess: () => {
      toast.ok('Usuario actualizado')
      onHecho()
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  })
  const cambioLogin = login.trim().toLowerCase() !== usuario.correo.toLowerCase()
  const valido = nombre.trim().length > 0 && /^[\p{L}\p{N}][^\p{C}]{2,99}$/u.test(login.trim().replace(/\s+/g, ' '))

  return (
    <Modal titulo={`Editar a ${usuario.nombre}`} onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (valido) guardar.mutate()
        }}
      >
        <div>
          <label className="etiqueta" htmlFor="usuario-nombre">
            Nombre completo
          </label>
          <input id="usuario-nombre" className="input" autoFocus maxLength={120} value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </div>
        <div>
          <label className="etiqueta" htmlFor="usuario-login">
            Usuario (con el que entra)
          </label>
          <input
            id="usuario-login"
            className="input font-mono"
            autoComplete="off"
            maxLength={100}
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
          {login.length > 0 && !valido && nombre.trim() !== '' && <p className="mt-1 text-xs text-error">De 3 a 100 caracteres, empezando con una letra o un número</p>}
          {cambioLogin && valido && <p className="mt-1 text-xs text-suave">Avísale: desde ahora entra con «{login.trim()}», su contraseña sigue igual.</p>}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primario" disabled={!valido || guardar.isPending}>
            {guardar.isPending ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
