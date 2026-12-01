import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { MdMenu, MdMenuOpen } from 'react-icons/md'
import { useAuth } from '../auth/AuthContext'
import { IcLuna, IcSol } from '../ui/Iconos'
import { urlApp } from '../ui/rutas'
import { useTema } from '../ui/tema'
import { usePendientesAtencion } from './AvisoAtencion'
import { Campana } from './Campana'
import { FotoUsuario } from './FotoUsuario'
import { ModalFoto } from './ModalFoto'
import { ModalMiClave } from './ModalClave'
import { EnVivoProvider, useEnVivo } from './EnVivo'
import { PresenciaProvider } from './Presencia'

const enlace = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-primario/10 text-primario' : 'text-suave hover:bg-elevado hover:text-texto'
  }`

function IndicadorEnVivo() {
  const enVivo = useEnVivo()
  return (
    <span
      className="flex items-center gap-1.5 px-2 text-[11px] text-suave"
      title={enVivo ? 'Recibes los cambios de otros usuarios al instante' : 'Reconectando…'}
    >
      <span className={`h-2 w-2 rounded-full ${enVivo ? 'bg-ok' : 'animate-pulse bg-aviso'}`} />
      {enVivo ? 'En vivo' : 'Reconectando…'}
    </span>
  )
}

export function AppLayout() {
  const { usuario, puede, salir } = useAuth()
  const [tema, alternarTema] = useTema()
  const [cambiandoClave, setCambiandoClave] = useState(false)
  const [cambiandoFoto, setCambiandoFoto] = useState(false)
  // El menú lateral se puede ocultar para tener más espacio; la elección se recuerda en este navegador.
  const [oculto, setOculto] = useState(() => {
    try {
      return localStorage.getItem('mintaka.menu.oculto') === '1'
    } catch {
      return false
    }
  })
  const alternarMenu = () =>
    setOculto((v) => {
      try {
        localStorage.setItem('mintaka.menu.oculto', v ? '0' : '1')
      } catch {
        /* sin almacenamiento: solo dura esta sesión */
      }
      return !v
    })
  const pendientesAtencion = usePendientesAtencion()
  if (!usuario) return null

  return (
    <PresenciaProvider>
    <EnVivoProvider>
    <div className="flex h-full">
      {!oculto && (
      <aside className="flex w-[15.5rem] shrink-0 flex-col border-r border-borde bg-lateral p-3">
        <div className="mb-6 flex items-center gap-2 px-1 pt-1">
          <img src={urlApp('/logo.svg')} alt="" className="h-8 w-8 shrink-0" />
          <span className="whitespace-nowrap font-display text-base font-extrabold tracking-tight">MintakaRQ</span>
          <span className="ml-auto flex items-center">
            <Campana />
            <button className="btn-icono" onClick={alternarMenu} aria-label="Ocultar el menú" title="Ocultar el menú">
              <MdMenuOpen size={20} />
            </button>
          </span>
        </div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Principal">
          {puede('ADMIN', 'COORDINADOR') && (
            <NavLink to="/indicadores" className={enlace}>
              Indicadores
            </NavLink>
          )}
          <NavLink to="/" end className={enlace}>
            Requerimientos
          </NavLink>
          {puede('ADMIN', 'COORDINADOR', 'DESARROLLADOR') && (
            <NavLink to="/mi-trabajo" className={enlace}>
              Mi trabajo
            </NavLink>
          )}
          <NavLink to="/documentos" className={enlace}>
            Documentos
          </NavLink>
          {puede('ADMIN', 'COORDINADOR') && (
            <NavLink to="/atencion" className={enlace}>
              Por atender
              {pendientesAtencion > 0 && (
                <span className="ml-auto rounded-full bg-primario px-1.5 text-[11px] font-bold text-white" aria-label={`${pendientesAtencion} pendientes`}>
                  {pendientesAtencion}
                </span>
              )}
            </NavLink>
          )}
          {puede('ADMIN', 'COORDINADOR') && (
            <NavLink to="/admin" className={enlace}>
              Administración
            </NavLink>
          )}
        </nav>
        <div className="border-t border-borde pt-3">
          <IndicadorEnVivo />
          <div className="mb-2 flex items-center gap-2 px-2">
            <button type="button" className="rounded-full transition-opacity hover:opacity-80" onClick={() => setCambiandoFoto(true)} title="Cambiar mi foto" aria-label="Cambiar mi foto de perfil">
              <FotoUsuario usuarioId={usuario.id} nombre={usuario.nombre} tam={32} />
            </button>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{usuario.nombre}</p>
              <p className="truncate text-[11px] text-suave">{usuario.roles.join(' · ')}</p>
            </div>
          </div>
          <button className="mb-1 block px-2 text-xs text-suave underline hover:text-texto" onClick={() => setCambiandoFoto(true)}>
            Cambiar mi foto
          </button>
          {usuario.conClave && (
            <button className="mb-2 px-2 text-xs text-suave underline hover:text-texto" onClick={() => setCambiandoClave(true)}>
              Cambiar mi contraseña
            </button>
          )}
          <div className="flex gap-2">
            <button className="btn flex-1" onClick={salir}>
              Cerrar sesión
            </button>
            <button
              className="btn px-2.5"
              onClick={alternarTema}
              aria-label={tema === 'claro' ? 'Cambiar a tema oscuro' : 'Cambiar a tema claro'}
              title={tema === 'claro' ? 'Tema oscuro' : 'Tema claro'}
            >
              {tema === 'claro' ? <IcLuna width={16} height={16} /> : <IcSol width={16} height={16} />}
            </button>
          </div>
        </div>
      </aside>
      )}
      {oculto && (
        <div className="fixed left-3 top-3 z-40 flex items-center gap-1 rounded-xl border border-borde bg-tarjeta p-1 shadow-[0_2px_8px_var(--c-sombra)]">
          <button className="btn-icono" onClick={alternarMenu} aria-label="Mostrar el menú" title="Mostrar el menú">
            <MdMenu size={20} />
          </button>
          <Campana />
        </div>
      )}
      <main className={`min-w-0 flex-1 ${oculto ? 'pl-[5.5rem]' : ''}`}>
        <Outlet />
      </main>
      {cambiandoFoto && <ModalFoto onCerrar={() => setCambiandoFoto(false)} />}
      {cambiandoClave && <ModalMiClave onCerrar={() => setCambiandoClave(false)} />}
    </div>
    </EnVivoProvider>
    </PresenciaProvider>
  )
}
