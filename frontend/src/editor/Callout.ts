import { mergeAttributes, Node } from '@tiptap/core'

/** Tipos de llamada; el icono Material de cada uno se dibuja por CSS (ver index.css). */
export const TIPOS_LLAMADA = ['info', 'idea', 'aviso', 'reunion'] as const

/**
 * Bloque "llamada" (caja resaltada con icono), como en Notion. Contiene otros bloques.
 * Los documentos antiguos guardaban un emoji en `icono`: cualquier valor desconocido se muestra como "info".
 */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      icono: {
        default: 'idea',
        parseHTML: (el) => el.getAttribute('data-icono') ?? 'idea',
        renderHTML: (attrs) => ({ 'data-icono': attrs.icono as string }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '' }), 0]
  },
})
