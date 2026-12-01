import { fechaCorta } from '../ui/formato'

type Nodo = Record<string, unknown>

const texto = (t: string): Nodo => ({ type: 'text', text: t })
const parrafo = (t = ''): Nodo => (t ? { type: 'paragraph', content: [texto(t)] } : { type: 'paragraph' })
const titulo = (nivel: number, t: string): Nodo => ({ type: 'heading', attrs: { level: nivel }, content: [texto(t)] })
const viñetas = (items: string[]): Nodo => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [parrafo(i)] })),
})
const tareas = (items: string[]): Nodo => ({
  type: 'taskList',
  content: items.map((i) => ({ type: 'taskItem', attrs: { checked: false }, content: [parrafo(i)] })),
})
const llamada = (icono: string, hijos: Nodo[]): Nodo => ({ type: 'callout', attrs: { icono }, content: hijos })

export const doc = (...bloques: Nodo[]): Record<string, unknown> => ({ type: 'doc', content: bloques })

export interface Plantilla {
  id: 'blanco' | 'reunion' | 'tecnica'
  nombre: string
  descripcion: string
  icono: string
  titulo: () => string
  contenido: () => Record<string, unknown> | undefined
}

/** Plantillas de nota: la de "Reunión con el analista" cubre el caso de anotar cada conversación sobre un RQ. */
export const PLANTILLAS: Plantilla[] = [
  { id: 'blanco', nombre: 'En blanco', descripcion: 'Una página vacía', icono: 'mi:description:#64748B', titulo: () => 'Sin título', contenido: () => undefined },
  {
    id: 'reunion',
    nombre: 'Reunión con el analista',
    descripcion: 'Fecha, participantes, temas, acuerdos y pendientes',
    icono: 'mi:event-note:#D91B24',
    titulo: () => `Reunión ${fechaCorta(new Date().toISOString().slice(0, 10))}`,
    contenido: () =>
      doc(
        llamada('reunion', [parrafo(`Fecha: ${fechaCorta(new Date().toISOString().slice(0, 10))}`), parrafo('Participantes: ')]),
        titulo(3, 'Temas tratados'),
        viñetas(['']),
        titulo(3, 'Lo que explicó el analista'),
        parrafo(),
        titulo(3, 'Acuerdos'),
        viñetas(['']),
        titulo(3, 'Dudas pendientes'),
        tareas(['']),
      ),
  },
  {
    id: 'tecnica',
    nombre: 'Especificación técnica',
    descripcion: 'Alcance, flujo, reglas de negocio y pruebas',
    icono: 'mi:extension:#2563EB',
    titulo: () => 'Especificación técnica',
    contenido: () =>
      doc(
        llamada('idea', [parrafo('Resumen en una o dos frases de qué se construye y por qué.')]),
        titulo(2, 'Alcance'),
        viñetas(['']),
        titulo(2, 'Flujo funcional'),
        parrafo(),
        titulo(2, 'Reglas de negocio'),
        viñetas(['']),
        titulo(2, 'Cambios técnicos'),
        viñetas(['']),
        titulo(2, 'Pruebas'),
        tareas(['']),
      ),
  },
]
