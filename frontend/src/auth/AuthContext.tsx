import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, guardarToken, obtenerToken } from '../api/cliente'
import type { Sesion, Usuario } from '../api/tipos'

interface AuthCtx {
  usuario: Usuario | null
  cargando: boolean
  puede: (...roles: string[]) => boolean
  loginDev: (correo: string) => Promise<void>
  loginPiloto: (correo: string, clave: string) => Promise<void>
  /** Punto de enganche para MSAL: recibe el id_token de Microsoft y abre sesión. */
  loginMicrosoft: (idToken: string) => Promise<void>
  salir: () => void
}

const Ctx = createContext<AuthCtx | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState<boolean>(() => obtenerToken() !== null)
  const qc = useQueryClient()

  const salir = useCallback(() => {
    guardarToken(null)
    setUsuario(null)
    qc.clear()
  }, [qc])

  // Restaurar sesión desde el token guardado
  useEffect(() => {
    if (!obtenerToken()) return
    api<{ id: number; correo: string; nombre: string; roles: string[]; conClave?: boolean }>('/api/auth/me')
      .then((yo) => setUsuario({ ...yo, activo: true }))
      .catch(() => guardarToken(null))
      .finally(() => setCargando(false))
  }, [])

  useEffect(() => {
    window.addEventListener('gestorrq:sesion-expirada', salir)
    return () => window.removeEventListener('gestorrq:sesion-expirada', salir)
  }, [salir])

  const abrir = useCallback((s: Sesion) => {
    guardarToken(s.token)
    setUsuario(s.usuario)
  }, [])

  const valor = useMemo<AuthCtx>(
    () => ({
      usuario,
      cargando,
      puede: (...roles) => !!usuario && roles.some((r) => usuario.roles.includes(r)),
      loginDev: async (correo) => abrir(await api<Sesion>('/api/auth/dev-login', { body: { correo } })),
      loginPiloto: async (correo, clave) => abrir(await api<Sesion>('/api/auth/piloto', { body: { correo, clave } })),
      loginMicrosoft: async (idToken) => abrir(await api<Sesion>('/api/auth/microsoft', { body: { idToken } })),
      salir,
    }),
    [usuario, cargando, abrir, salir],
  )

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return ctx
}
