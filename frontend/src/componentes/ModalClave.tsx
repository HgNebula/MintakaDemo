import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { MdOutlineVisibility, MdOutlineVisibilityOff } from 'react-icons/md'
import { api } from '../api/cliente'
import type { Usuario } from '../api/tipos'
import { Modal } from '../ui/Modal'
import { mensajeDeError, toast } from '../ui/toast'

/** Contraseña de 12 caracteres sin letras ambiguas (0/O, 1/l/I), generada con el generador seguro del navegador. */
function generar(): string {
  const alfabeto = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from(crypto.getRandomValues(new Uint32Array(12)), (n) => alfabeto[n % alfabeto.length]).join('')
}

function CampoClave({ id, etiqueta, valor, onCambio, ver, autoFocus }: { id: string; etiqueta: string; valor: string; onCambio: (v: string) => void; ver: boolean; autoFocus?: boolean }) {
  return (
    <div>
      <label className="etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      <input id={id} className="input font-mono" type={ver ? 'text' : 'password'} autoComplete="new-password" autoFocus={autoFocus} value={valor} maxLength={72} onChange={(e) => onCambio(e.target.value)} />
    </div>
  )
}

/** Poner o cambiar la contraseña de OTRA persona (administrador, o coordinador salvo a un administrador). */
export function ModalClave({ usuario, onCerrar, onHecho }: { usuario: Usuario; onCerrar: () => void; onHecho: () => void }) {
  const [clave, setClave] = useState('')
  const [ver, setVer] = useState(true)
  const guardar = useMutation({
    mutationFn: () => api<Usuario>(`/api/usuarios/${usuario.id}/clave`, { method: 'PUT', body: { clave } }),
    onSuccess: () => {
      toast.ok(`Contraseña de ${usuario.nombre} guardada`)
      onHecho()
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  })
  const quitar = useMutation({
    mutationFn: () => api<Usuario>(`/api/usuarios/${usuario.id}/clave`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.ok(`Se quitó la contraseña de ${usuario.nombre}`)
      onHecho()
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  })
  const valida = clave.length >= 6 && clave.length <= 72

  return (
    <Modal titulo={`Contraseña de ${usuario.nombre}`} onCerrar={onCerrar}>
      <p className="mb-4 text-sm text-suave">
        {usuario.nombre} entrará con el usuario <span className="font-medium text-texto">{usuario.correo}</span> y esta contraseña. Compártela por un canal seguro: una vez guardada no se puede volver a ver (solo cambiarla).
      </p>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (valida) guardar.mutate()
        }}
      >
        <CampoClave id="clave-nueva" etiqueta="Nueva contraseña (6 a 72 caracteres)" valor={clave} onCambio={setClave} ver={ver} autoFocus />
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn" onClick={() => setClave(generar())}>
            Generar una segura
          </button>
          <button type="button" className="btn-icono" aria-label={ver ? 'Ocultar la contraseña' : 'Mostrar la contraseña'} aria-pressed={ver} onClick={() => setVer((v) => !v)}>
            {ver ? <MdOutlineVisibilityOff size={18} /> : <MdOutlineVisibility size={18} />}
          </button>
          {clave.length > 0 && !valida && <span className="text-xs text-error">{clave.length < 6 ? 'Mínimo 6 caracteres' : 'Máximo 72 caracteres'}</span>}
        </div>
        <div className="flex items-center justify-between pt-2">
          {usuario.conClave ? (
            <button
              type="button"
              className="text-sm text-suave underline hover:text-error"
              disabled={quitar.isPending}
              onClick={() => {
                if (window.confirm(`¿Quitar la contraseña de ${usuario.nombre}? Ya no podrá entrar hasta que le asignes otra.`)) quitar.mutate()
              }}
            >
              Quitar contraseña
            </button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onCerrar}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primario" disabled={!valida || guardar.isPending}>
              {guardar.isPending ? 'Guardando…' : 'Guardar'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  )
}

/** Cambiar MI contraseña (solo si ya tengo una personal): pide la actual. */
export function ModalMiClave({ onCerrar }: { onCerrar: () => void }) {
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [repetida, setRepetida] = useState('')
  const [ver, setVer] = useState(false)
  const cambiar = useMutation({
    mutationFn: () => api<void>('/api/auth/mi-clave', { method: 'PUT', body: { actual, nueva } }),
    onSuccess: () => {
      toast.ok('Contraseña cambiada')
      onCerrar()
    },
    onError: (e) => toast.error(mensajeDeError(e)),
  })
  const valida = nueva.length >= 6 && nueva.length <= 72 && nueva === repetida && actual.length > 0

  return (
    <Modal titulo="Cambiar mi contraseña" onCerrar={onCerrar}>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (valida) cambiar.mutate()
        }}
      >
        <CampoClave id="clave-actual" etiqueta="Contraseña actual" valor={actual} onCambio={setActual} ver={ver} autoFocus />
        <CampoClave id="clave-nueva-propia" etiqueta="Nueva contraseña (6 a 72 caracteres)" valor={nueva} onCambio={setNueva} ver={ver} />
        <CampoClave id="clave-repetida" etiqueta="Repite la nueva contraseña" valor={repetida} onCambio={setRepetida} ver={ver} />
        {repetida.length > 0 && nueva !== repetida && <p className="text-xs text-error">Las contraseñas no coinciden</p>}
        <label className="flex cursor-pointer items-center gap-2 text-sm text-suave">
          <input type="checkbox" className="accent-primario" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar lo que escribo
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn" onClick={onCerrar}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primario" disabled={!valida || cambiar.isPending}>
            {cambiar.isPending ? 'Guardando…' : 'Cambiar contraseña'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
