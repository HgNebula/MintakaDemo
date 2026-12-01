import { useEffect, useState } from 'react'

type Tipo = 'ok' | 'error' | 'info'
interface Aviso {
  id: number
  tipo: Tipo
  texto: string
}

let contador = 0
const oyentes = new Set<(a: Aviso) => void>()

export const toast = {
  ok: (texto: string) => emitir('ok', texto),
  error: (texto: string) => emitir('error', texto),
  info: (texto: string) => emitir('info', texto),
}

function emitir(tipo: Tipo, texto: string) {
  const aviso = { id: ++contador, tipo, texto }
  oyentes.forEach((o) => o(aviso))
}

export function mensajeDeError(e: unknown): string {
  return e instanceof Error ? e.message : 'Ocurrió un error inesperado'
}

export function Toaster() {
  const [avisos, setAvisos] = useState<Aviso[]>([])

  useEffect(() => {
    const oyente = (a: Aviso) => {
      setAvisos((prev) => [...prev, a])
      window.setTimeout(() => setAvisos((prev) => prev.filter((x) => x.id !== a.id)), 4500)
    }
    oyentes.add(oyente)
    return () => {
      oyentes.delete(oyente)
    }
  }, [])

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex flex-col gap-2">
      {avisos.map((a) => (
        <div
          key={a.id}
          role="status"
          className={`pointer-events-auto max-w-sm rounded-lg border px-4 py-2.5 text-sm shadow-panel ${
            a.tipo === 'ok'
              ? 'border-ok/40 bg-tarjeta text-ok'
              : a.tipo === 'info'
                ? 'border-primario/40 bg-tarjeta text-texto'
                : 'border-error/40 bg-tarjeta text-error'
          }`}
        >
          {a.texto}
        </div>
      ))}
    </div>
  )
}
