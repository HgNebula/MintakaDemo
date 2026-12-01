import { useEffect, type ReactNode } from 'react'

interface Props {
  titulo: string
  onCerrar: () => void
  children: ReactNode
  ancho?: string
}

export function Modal({ titulo, onCerrar, children, ancho = 'max-w-md' }: Props) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', alTeclear)
    return () => window.removeEventListener('keydown', alTeclear)
  }, [onCerrar])

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-overlay p-4" onMouseDown={onCerrar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className={`tarjeta w-full ${ancho} max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 shadow-panel`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 font-display text-lg font-bold">{titulo}</h2>
        {children}
      </div>
    </div>
  )
}
