import { useState } from 'react'
import { useBorrarComentario, useComentar, useComentarios } from '../api/hooks'
import { useAuth } from '../auth/AuthContext'
import { fechaHora } from '../ui/formato'
import { mensajeDeError, toast } from '../ui/toast'
import { Avatar } from './Avatares'

export function ComentariosTab({ rqId }: { rqId: number }) {
  const { usuario, puede } = useAuth()
  const { data: comentarios = [], isLoading } = useComentarios(rqId)
  const comentar = useComentar(rqId)
  const borrar = useBorrarComentario(rqId)
  const [texto, setTexto] = useState('')

  async function enviar() {
    const t = texto.trim()
    if (!t) return
    try {
      await comentar.mutateAsync(t)
      setTexto('')
    } catch (e) {
      toast.error(mensajeDeError(e))
    }
  }

  return (
    <div>
      {isLoading && <p className="text-suave">Cargando…</p>}
      <ul className="mb-5 space-y-4">
        {comentarios.map((c) => (
          <li key={c.id} className="flex gap-3">
            <Avatar nombre={c.usuario} usuarioId={c.usuarioId} tam={30} />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-suave">
                <span className="font-semibold text-texto">{c.usuario}</span> · {fechaHora(c.creadoEn)}
                {(puede('ADMIN') || c.usuarioId === usuario?.id) && (
                  <button
                    className="ml-2 text-suave hover:text-error"
                    onClick={() => window.confirm('¿Borrar este comentario?') && borrar.mutate(c.id, { onError: (e) => toast.error(mensajeDeError(e)) })}
                  >
                    borrar
                  </button>
                )}
              </p>
              <p className="mt-1 whitespace-pre-wrap rounded-lg bg-elevado px-3 py-2 text-[13px] leading-relaxed">{c.texto}</p>
            </div>
          </li>
        ))}
        {!isLoading && comentarios.length === 0 && <li className="py-6 text-center text-suave">Aún no hay comentarios.</li>}
      </ul>

      <div className="sticky bottom-0 bg-lateral pt-2">
        <textarea
          className="input min-h-20 resize-y"
          placeholder="Escribe un comentario… (Ctrl+Enter para enviar)"
          maxLength={2000}
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void enviar()
          }}
        />
        <div className="mt-2 flex justify-end">
          <button className="btn btn-primario" disabled={comentar.isPending || !texto.trim()} onClick={() => void enviar()}>
            Comentar
          </button>
        </div>
      </div>
    </div>
  )
}
