import { useCallback, useState } from 'react'

export type Tema = 'claro' | 'oscuro'
const CLAVE = 'gestorrq.tema'

export function temaGuardado(): Tema {
  try {
    return localStorage.getItem(CLAVE) === 'oscuro' ? 'oscuro' : 'claro'
  } catch {
    return 'claro'
  }
}

function aplicar(t: Tema) {
  if (t === 'oscuro') document.documentElement.setAttribute('data-tema', 'oscuro')
  else document.documentElement.removeAttribute('data-tema')
}

/** Tema claro (ladrillo) por defecto; el oscuro es opcional y se recuerda en este navegador. */
export function useTema(): [Tema, () => void] {
  const [tema, setTema] = useState<Tema>(temaGuardado)
  const alternar = useCallback(() => {
    const nuevo: Tema = tema === 'claro' ? 'oscuro' : 'claro'
    aplicar(nuevo)
    try {
      localStorage.setItem(CLAVE, nuevo)
    } catch {
      /* preferencia no persistida */
    }
    setTema(nuevo)
  }, [tema])
  return [tema, alternar]
}

export function aplicarTemaInicial() {
  aplicar(temaGuardado())
}
