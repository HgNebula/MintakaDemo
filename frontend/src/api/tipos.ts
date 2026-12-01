export type Rol = 'ADMIN' | 'COORDINADOR' | 'ANALISTA' | 'COMERCIAL' | 'DESARROLLADOR' | 'QA'

export interface Usuario {
  id: number
  correo: string
  nombre: string
  activo: boolean
  roles: string[]
  /** Tiene contraseña personal (el servidor nunca envía la contraseña ni su hash). */
  conClave?: boolean
}

export interface Sesion {
  token: string
  usuario: Usuario
}

export interface ConfigAuth {
  microsoft: boolean
  dev: boolean
  /** Acceso de prueba con código compartido (mientras no hay Microsoft 365). */
  piloto?: boolean
  tenantId: string | null
  clientId: string | null
  correosDev: string[]
}

export interface IdNombre {
  id: number
  nombre: string
}

export interface ItemCatalogo extends IdNombre {
  activo: boolean
}

export interface Estado {
  id: number
  codigo: string
  nombre: string
  orden: number
  color: string
  esInicial: boolean
  esFinal: boolean
}

export interface Transicion {
  origenId: number
  destinoId: number
  roles: string[]
}

export interface Flujo {
  estados: Estado[]
  transiciones: Transicion[]
}

export interface Responsable {
  usuarioId: number
  nombre: string
  correo: string
  rolEnRq: string
}

export type NivelCarga = 'LIBRE' | 'NORMAL' | 'SATURADO'

export interface KpiCarga {
  usuarioId: number
  nombre: string
  asignados: number
  enDesarrollo: number
  enCalidad: number
  /** Asignado + En desarrollo: es lo que cuenta para el cuello de botella. */
  activos: number
  vencidos: number
  proximoFin: string | null
  /** Fases suyas en Asignado o En desarrollo (cuentan dentro de «activos»). */
  fasesActivas: number
  soportesMes: number
  /** Soportes abiertos ahora mismo. */
  soporteEnCurso: number
  /** Soportes abiertos hace 8 horas o más. */
  soportesEstancados: number
  minutosSoporteMes: number
  nivel: NivelCarga
}

export interface KpiRq {
  id: number
  codigo: string
  titulo: string
  estado: string
  estadoColor: string
  responsables: { usuarioId: number; nombre: string }[]
  fechaFin?: string
  diasVencido?: number
  vencePronto?: 'hoy' | 'mañana'
  diasSinMovimiento?: number
}

export interface KpiSoporteEstancado {
  id: number
  usuarioId: number
  usuario: string
  titulo: string
  minutos: number
  /** Abierto desde hace más de 1 día. */
  critico: boolean
}

export interface Kpis {
  generadoEn: string
  limiteCarga: number
  totales: {
    activos: number
    terminados: number
    sinAsignar: number
    vencidos: number
    porVencer: number
    terminadosMes: number
    tiempoMedioEntregaDias: number | null
    terminadosEnMuestra: number
    libres: number
    saturados: number
    soportesMes: number
    minutosSoporteMes: number
    soportesEstancados: number
  }
  porEstado: { codigo: string; nombre: string; color: string; cantidad: number }[]
  carga: KpiCarga[]
  cuellosDeBotella: { personasSaturadas: KpiCarga[]; sinMovimiento: KpiRq[]; diasSinMovimiento: number; soportesEstancados: KpiSoporteEstancado[] }
  vencidos: KpiRq[]
  porVencer: KpiRq[]
}

export interface RqResumen {
  id: number
  codigo: string
  titulo: string
  cliente: IdNombre | null
  herramientas: IdNombre[]
  estado: Estado
  fechaInicio: string | null
  fechaFin: string | null
  duracionDias: number | null
  enCurso: boolean
  responsables: Responsable[]
  extracto: string | null
  adjuntos: number
  comentarios: number
  checklistTotal: number
  checklistHechos: number
  /** Fases del RQ (partes con su propio responsable) y cuántas están finalizadas. */
  fasesTotal: number
  fasesFinalizadas: number
  creadoPorId: number
  /** Quien pidió el RQ (en los importados de Smartsheet, el «Solicitado por»). */
  creadoPor: string | null
  /** Columna «Dirección» de Smartsheet. */
  direccion: string | null
  portadaUrl: string | null
  portadaColor: string | null
  version: number
  creadoEn: string
  actualizadoEn: string
  terminadoEn: string | null
}

export interface RqDetalle {
  rq: RqResumen
  contenido: Record<string, unknown> | null
  contenidoVersion: number | null
  creadoPor: string
}

export interface Pagina<T> {
  contenido: T[]
  pagina: number
  tamano: number
  totalElementos: number
  totalPaginas: number
}

export interface ColumnaTablero {
  estado: Estado
  total: number
  items: RqResumen[]
}

export interface HistorialItem {
  tipo: 'ESTADO' | 'CAMBIO'
  fecha: string
  usuario: string
  campo: string
  anterior: string | null
  nuevo: string | null
  comentario: string | null
}

export interface Adjunto {
  id: number
  nombre: string
  tipoMime: string
  tamanoBytes: number
  creadoEn: string
  subidoPor: number
}

export interface FiltrosRq {
  q?: string
  clienteId?: number[]
  herramientaId?: number[]
  estadoId?: number[]
  responsableId?: number
  desde?: string
  hasta?: string
}

export interface CamposEditables {
  titulo: string
  clienteId: number | null
  herramientaIds: number[]
  fechaInicio: string | null
  fechaFin: string | null
}

export interface Comentario {
  id: number
  usuarioId: number
  usuario: string
  texto: string
  creadoEn: string
}

export interface ItemChecklist {
  id: number
  texto: string
  hecho: boolean
  orden: number
  /** Persona a cargo de este punto (debe ser responsable del RQ). */
  responsableId: number | null
}

export interface Notificacion {
  id: number
  rqId: number | null
  tipo: string
  mensaje: string
  leida: boolean
  creadoEn: string
}

export interface Calendario {
  programados: RqResumen[]
  truncado: boolean
  sinFecha: RqResumen[]
}

export interface EventoEnVivo {
  tipo: string
  rqId: number | null
  codigo: string | null
  actorId: number | null
  actor: string
  mensaje: string
}

// ---------------------------------------------------------------- fases, soportes y bandeja «Por atender»

export type EstadoFase = 'PENDIENTE' | 'ASIGNADO' | 'EN_DESARROLLO' | 'FINALIZADO'

export interface Fase {
  id: number
  rqId: number
  rqCodigo: string
  rqTitulo: string
  cliente: IdNombre | null
  numero: number
  /** Código completo: RQEC0000123-F1 */
  codigo: string
  titulo: string
  herramienta: IdNombre | null
  responsable: { usuarioId: number; nombre: string } | null
  fechaInicio: string | null
  fechaFin: string | null
  estado: EstadoFase
  creadoPorId: number
  creadoEn: string
  terminadoEn: string | null
}

export interface Soporte {
  id: number
  usuarioId: number
  usuario: string
  titulo: string
  cliente: IdNombre | null
  herramienta: IdNombre | null
  nota: string | null
  inicio: string
  cierre: string | null
  enCurso: boolean
  /** Si está en curso, los minutos transcurridos hasta ahora. */
  minutos: number
  /** Imagen del correo que concluye el soporte (obligatoria para cerrar uno en curso). */
  evidenciaUrl: string | null
  /** Abierto hace 8 horas o más. */
  estancado: boolean
  /** Abierto hace más de 1 día. */
  critico: boolean
}

export interface AtencionRq {
  id: number
  codigo: string
  titulo: string
  desde: string
}

export interface Atencion {
  total: number
  fasesSinAsignar: { faseId: number; rqId: number; codigo: string; titulo: string; rqCodigo: string; rqTitulo: string; propuestaPor: string; desde: string }[]
  porConfirmar: AtencionRq[]
  sinAsignar: AtencionRq[]
  fasesCompletas: AtencionRq[]
}
