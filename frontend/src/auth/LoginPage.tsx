import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { MdOutlineVisibility, MdOutlineVisibilityOff } from 'react-icons/md'
import { ApiError } from '../api/cliente'
import { useConfigAuth } from '../api/hooks'
import { useAuth } from './AuthContext'
import { mensajeDeError, toast } from '../ui/toast'
import { urlApp } from '../ui/rutas'
import { pedirIdTokenMicrosoft } from './microsoft'

/** Paisaje de fondo: cielo azul noche, sol rojo de la marca y tres capas de montañas. */
function Paisaje() {
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
    >
      <defs>
        <linearGradient id="cielo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0b1530" />
          <stop offset="0.55" stopColor="#1d2f66" />
          <stop offset="1" stopColor="#5a4a7a" />
        </linearGradient>
        <radialGradient id="sol" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ff5a52" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#d91b24" stopOpacity="0.55" />
          <stop offset="1" stopColor="#d91b24" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="m1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b4f8f" />
          <stop offset="1" stopColor="#24356b" />
        </linearGradient>
        <linearGradient id="m2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#233468" />
          <stop offset="1" stopColor="#14214a" />
        </linearGradient>
        <linearGradient id="m3" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0f1a3d" />
          <stop offset="1" stopColor="#070d22" />
        </linearGradient>
      </defs>
      <rect width="1440" height="900" fill="url(#cielo)" />
      <circle cx="1010" cy="400" r="330" fill="url(#sol)" />
      <circle cx="1010" cy="400" r="92" fill="#ffe3e0" opacity="0.92" />
      <g fill="#fff" opacity="0.5">
        <circle cx="140" cy="110" r="1.6" />
        <circle cx="330" cy="70" r="1.2" />
        <circle cx="520" cy="150" r="1.8" />
        <circle cx="760" cy="60" r="1.3" />
        <circle cx="1240" cy="120" r="1.6" />
        <circle cx="1370" cy="220" r="1.2" />
        <circle cx="90" cy="260" r="1.2" />
      </g>
      <path d="M0 560 L170 440 L300 520 L470 380 L640 520 L790 430 L960 540 L1130 410 L1290 520 L1440 450 V900 H0 Z" fill="url(#m1)" />
      <path d="M0 650 L140 560 L300 640 L470 520 L650 650 L820 560 L1000 660 L1180 560 L1330 640 L1440 590 V900 H0 Z" fill="url(#m2)" />
      <path d="M0 760 L120 700 L260 770 L420 690 L600 780 L780 710 L960 790 L1140 710 L1300 780 L1440 730 V900 H0 Z" fill="url(#m3)" />
    </svg>
  )
}

function LogoMicrosoft() {
  return (
    <svg aria-hidden="true" viewBox="0 0 21 21" className="h-[18px] w-[18px]">
      <rect x="1" y="1" width="9" height="9" fill="#f25022" />
      <rect x="11" y="1" width="9" height="9" fill="#7fba00" />
      <rect x="1" y="11" width="9" height="9" fill="#00a4ef" />
      <rect x="11" y="11" width="9" height="9" fill="#ffb900" />
    </svg>
  )
}

export function LoginPage() {
  const { usuario, loginDev, loginMicrosoft, loginPiloto } = useAuth()
  const { data: config, isLoading, isError } = useConfigAuth()
  const [enviando, setEnviando] = useState(false)
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [verClave, setVerClave] = useState(false)
  // Tras demasiados intentos fallidos el servidor bloquea un rato y dice cuántos segundos faltan: se muestra una cuenta regresiva.
  const [libreEn, setLibreEn] = useState<number | null>(null)
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (libreEn === null) return
    const t = window.setInterval(() => {
      const n = Date.now()
      setAhora(n)
      if (n >= libreEn) setLibreEn(null)
    }, 1000)
    return () => window.clearInterval(t)
  }, [libreEn])
  const faltan = libreEn === null ? 0 : Math.max(0, Math.ceil((libreEn - ahora) / 1000))
  const reloj = `${Math.floor(faltan / 60)}:${String(faltan % 60).padStart(2, '0')}`

  if (usuario) return <Navigate to="/" replace />

  async function entrarDev(correo: string) {
    setEnviando(true)
    try {
      await loginDev(correo)
    } catch (e) {
      toast.error(mensajeDeError(e))
    } finally {
      setEnviando(false)
    }
  }

  async function entrarPiloto() {
    setEnviando(true)
    try {
      await loginPiloto(correo.trim(), clave)
    } catch (e) {
      if (e instanceof ApiError && e.codigo === 'DEMASIADOS_INTENTOS' && Number(e.campos?.segundos) > 0) {
        setAhora(Date.now())
        setLibreEn(Date.now() + Number(e.campos?.segundos) * 1000)
      } else {
        toast.error(mensajeDeError(e))
      }
    } finally {
      setEnviando(false)
    }
  }

  async function entrarMicrosoft() {
    if (!config?.tenantId || !config.clientId) return
    setEnviando(true)
    try {
      await loginMicrosoft(await pedirIdTokenMicrosoft(config.tenantId, config.clientId))
    } catch (e) {
      // Cerrar la ventana de Microsoft sin elegir cuenta no es un error que mostrar.
      const codigo = (e as { errorCode?: string }).errorCode
      if (codigo !== 'user_cancelled') toast.error(mensajeDeError(e))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <main className="relative flex min-h-full items-center justify-center overflow-hidden p-5">
      <Paisaje />

      <div
        className="relative w-full max-w-[420px] rounded-3xl border border-white/25 p-9 text-white shadow-[0_24px_80px_rgba(4,8,24,0.55)] backdrop-blur-2xl"
        style={{ background: 'linear-gradient(160deg, rgba(255,255,255,0.20), rgba(16,26,60,0.42))' }}
      >
        <header className="mb-8 text-center">
          <img src={urlApp('/logo.svg')} alt="" className="mx-auto mb-4 h-14 w-14 drop-shadow-lg" />
          <h1 className="font-display text-[28px] font-extrabold tracking-tight">MintakaRQ</h1>
          <p className="mt-1 text-sm text-white/75">Gestión de requerimientos</p>
        </header>

        {isLoading && <p className="text-center text-sm text-white/75">Cargando…</p>}
        {isError && (
          <p className="rounded-lg border border-red-300/40 bg-red-500/20 px-3 py-2 text-center text-sm text-white">
            No se pudo contactar con el servidor.
          </p>
        )}

        {config?.microsoft && (
          <button
            className="flex w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-[#1b1b1b] shadow-lg transition hover:bg-white/90 disabled:opacity-60"
            disabled={enviando}
            onClick={() => void entrarMicrosoft()}
          >
            <LogoMicrosoft />
            Iniciar sesión con Microsoft 365
          </button>
        )}
        {config?.microsoft && config?.piloto && (
          <div className="my-5 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">
            <span className="h-px flex-1 bg-white/25" />
            o con tu contraseña
            <span className="h-px flex-1 bg-white/25" />
          </div>
        )}
        {config?.piloto && (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void entrarPiloto()
            }}
          >
            <label className="text-xs font-medium text-white/80">
              Usuario
              <input
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                autoFocus
                value={correo}
                onChange={(e) => setCorreo(e.target.value)}
                placeholder="tu usuario"
                className="mt-1 w-full rounded-xl border border-white/25 bg-white/10 px-4 py-2.5 text-sm text-white outline-none placeholder:text-white/40 focus:border-white/60 focus:bg-white/15"
              />
            </label>
            <label className="text-xs font-medium text-white/80">
              Contraseña
              <div className="relative mt-1">
                <input
                  type={verClave ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={clave}
                  onChange={(e) => setClave(e.target.value)}
                  className="w-full rounded-xl border border-white/25 bg-white/10 py-2.5 pl-4 pr-11 text-sm text-white outline-none placeholder:text-white/40 focus:border-white/60 focus:bg-white/15"
                />
                <button
                  type="button"
                  onClick={() => setVerClave((v) => !v)}
                  aria-label={verClave ? 'Ocultar el código' : 'Mostrar el código'}
                  aria-pressed={verClave}
                  title={verClave ? 'Ocultar' : 'Mostrar'}
                  className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-white/60 transition hover:text-white focus-visible:text-white focus-visible:outline-none"
                >
                  {verClave ? <MdOutlineVisibilityOff size={20} /> : <MdOutlineVisibility size={20} />}
                </button>
              </div>
            </label>
            {faltan > 0 && (
              <p role="alert" className="rounded-xl border border-red-300/40 bg-red-500/20 px-3 py-2 text-center text-sm text-white">
                Demasiados intentos fallidos. Podrás intentarlo de nuevo en <b className="tabular-nums">{reloj}</b>
              </p>
            )}
            <button
              type="submit"
              disabled={enviando || faltan > 0 || !correo.trim() || !clave}
              className="mt-1 w-full rounded-xl bg-white px-4 py-3 text-sm font-semibold text-[#1b1b1b] shadow-lg transition hover:bg-white/90 disabled:opacity-60"
            >
              {faltan > 0 ? `Espera ${reloj}` : enviando ? 'Entrando…' : 'Entrar'}
            </button>
            <p className="text-center text-[11px] text-white/55">Entra con el usuario y la contraseña que te dio el administrador.</p>
          </form>
        )}
        {config && !config.microsoft && !config.piloto && !config.dev && (
          <p className="mb-2 rounded-xl border border-amber-200/40 bg-amber-300/15 px-3 py-2 text-xs text-white/90">
            El acceso con Microsoft 365 aún no está configurado en este entorno.
          </p>
        )}

        {config?.dev && (
          <section className="mt-6">
            <div className="mb-3 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">
              <span className="h-px flex-1 bg-white/25" />
              Acceso de desarrollo
              <span className="h-px flex-1 bg-white/25" />
            </div>
            <div className="flex flex-col gap-2">
              {config.correosDev.map((c) => (
                <button
                  key={c}
                  className="flex items-center justify-between rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm text-white transition hover:bg-white/20 disabled:opacity-50"
                  disabled={enviando}
                  onClick={() => void entrarDev(c)}
                >
                  <span>{c}</span>
                  <span className="text-xs text-white/60">entrar</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <p className="mt-8 text-center text-xs text-white/50">Acceso solo para usuarios registrados</p>
      </div>
    </main>
  )
}
