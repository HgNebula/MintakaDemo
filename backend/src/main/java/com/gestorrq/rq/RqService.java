package com.gestorrq.rq;

import com.gestorrq.adjunto.AdjuntoRepository;
import com.gestorrq.adjunto.AdjuntoRq;
import com.gestorrq.catalogo.Cliente;
import com.gestorrq.catalogo.ClienteRepository;
import com.gestorrq.catalogo.Herramienta;
import com.gestorrq.catalogo.HerramientaRepository;
import com.gestorrq.comun.IdNombre;
import com.gestorrq.comun.NegocioException;
import com.gestorrq.comun.PaginaDto;
import com.gestorrq.comun.TextoPlano;
import com.gestorrq.flujo.Estado;
import com.gestorrq.flujo.FlujoService;
import com.gestorrq.flujo.FlujoService.EstadoDto;
import com.gestorrq.notificacion.NotificadorRq;
import com.gestorrq.rq.Repositorios.*;
import com.gestorrq.rq.RqDtos.*;
import com.gestorrq.seguridad.UsuarioActual;
import com.gestorrq.usuario.Usuario;
import com.gestorrq.usuario.UsuarioRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class RqService {
    private static final String CONTADOR_RQ = "RQ";
    private static final int MAX_TABLERO_POR_COLUMNA = 100;
    private static final int LARGO_EXTRACTO = 240;

    /** Datos agregados de un RQ que se muestran en tarjetas y filas. */
    private record Extras(String extracto, int adjuntos, int comentarios, int checklistTotal, int checklistHechos) {
        static final Extras VACIO = new Extras(null, 0, 0, 0, 0);
    }

    private final RequerimientoRepository rqs;
    private final ContenidoRepository contenidos;
    private final ResponsableRepository responsables;
    private final HistorialEstadoRepository histEstados;
    private final HistorialCambioRepository histCambios;
    private final ContadorRepository contadores;
    private final ComentarioRepository comentarios;
    private final ChecklistRepository checklist;
    private final AdjuntoRepository adjuntos;
    private final ClienteRepository clientes;
    private final HerramientaRepository herramientas;
    private final UsuarioRepository usuarios;
    private final FlujoService flujo;
    private final NotificadorRq notificador;
    private final com.gestorrq.eliminacion.SolicitudRepository solicitudes;

    public RqService(RequerimientoRepository rqs, ContenidoRepository contenidos, ResponsableRepository responsables,
                     HistorialEstadoRepository histEstados, HistorialCambioRepository histCambios,
                     ContadorRepository contadores, ComentarioRepository comentarios, ChecklistRepository checklist,
                     AdjuntoRepository adjuntos, ClienteRepository clientes, HerramientaRepository herramientas,
                     UsuarioRepository usuarios, FlujoService flujo, NotificadorRq notificador,
                     com.gestorrq.eliminacion.SolicitudRepository solicitudes) {
        this.rqs = rqs;
        this.contenidos = contenidos;
        this.responsables = responsables;
        this.histEstados = histEstados;
        this.histCambios = histCambios;
        this.contadores = contadores;
        this.comentarios = comentarios;
        this.checklist = checklist;
        this.adjuntos = adjuntos;
        this.clientes = clientes;
        this.herramientas = herramientas;
        this.usuarios = usuarios;
        this.flujo = flujo;
        this.notificador = notificador;
        this.solicitudes = solicitudes;
    }

    // ------------------------------------------------------------------ lectura

    @Transactional(readOnly = true)
    public PaginaDto<RqResumenDto> listar(FiltroRq filtro, Pageable pageable) {
        Page<Requerimiento> page = rqs.findAll(RqSpecs.de(filtro), pageable);
        List<RqResumenDto> items = resumenes(page.getContent());
        Map<Long, RqResumenDto> porId = items.stream().collect(Collectors.toMap(RqResumenDto::id, r -> r));
        return PaginaDto.de(page, r -> porId.get(r.getId()));
    }

    @Transactional(readOnly = true)
    public List<ColumnaTableroDto> tablero(FiltroRq filtro) {
        List<ColumnaTableroDto> columnas = new ArrayList<>();
        for (EstadoDto estado : flujo.flujo().estados()) {
            Pageable p = PageRequest.of(0, MAX_TABLERO_POR_COLUMNA, Sort.by(Sort.Direction.DESC, "actualizadoEn", "id"));
            Page<Requerimiento> page = rqs.findAll(RqSpecs.conEstado(filtro, estado.id()), p);
            columnas.add(new ColumnaTableroDto(estado, page.getTotalElements(), resumenes(page.getContent())));
        }
        return columnas;
    }

    private static final int MAX_CALENDARIO = 500;
    private static final int MAX_SIN_FECHA = 100;

    @Transactional(readOnly = true)
    public CalendarioDto calendario(FiltroRq filtro, LocalDate desde, LocalDate hasta) {
        if (desde == null || hasta == null || hasta.isBefore(desde)) {
            throw NegocioException.invalido("VENTANA_INVALIDA", "El rango de fechas no es válido");
        }
        if (java.time.temporal.ChronoUnit.DAYS.between(desde, hasta) > 400) {
            throw NegocioException.invalido("VENTANA_GRANDE", "El rango no puede superar 400 días");
        }
        Page<Requerimiento> prog = rqs.findAll(RqSpecs.de(filtro.conVentana(desde, hasta)),
            PageRequest.of(0, MAX_CALENDARIO, Sort.by(Sort.Direction.ASC, "fechaInicio", "id")));
        Page<Requerimiento> sin = rqs.findAll(RqSpecs.de(filtro.soloSinFecha()),
            PageRequest.of(0, MAX_SIN_FECHA, Sort.by(Sort.Direction.DESC, "actualizadoEn", "id")));
        return new CalendarioDto(resumenes(prog.getContent()), prog.getTotalElements() > MAX_CALENDARIO, resumenes(sin.getContent()));
    }

    @Transactional(readOnly = true)
    public RqDetalleDto detalle(Long id) {
        return armarDetalle(cargar(id));
    }

    @Transactional(readOnly = true)
    public List<HistorialItemDto> historial(Long id) {
        cargar(id);
        List<RqHistorialEstado> estados = histEstados.findByRqIdOrderByCreadoEnDescIdDesc(id);
        List<RqHistorialCambio> cambios = histCambios.findByRqIdOrderByCreadoEnDescIdDesc(id);

        Set<Long> userIds = new HashSet<>();
        estados.forEach(e -> userIds.add(e.getUsuarioId()));
        cambios.forEach(c -> userIds.add(c.getUsuarioId()));
        Map<Long, String> nombres = usuarios.findByIdIn(userIds).stream()
            .collect(Collectors.toMap(Usuario::getId, Usuario::getNombre));
        Map<Integer, String> estadoNombres = flujo.flujo().estados().stream()
            .collect(Collectors.toMap(EstadoDto::id, EstadoDto::nombre));

        List<HistorialItemDto> items = new ArrayList<>();
        for (RqHistorialEstado e : estados) {
            items.add(new HistorialItemDto("ESTADO", e.getCreadoEn(), nombres.getOrDefault(e.getUsuarioId(), "?"), "estado",
                e.getEstadoAnteriorId() == null ? null : estadoNombres.get(e.getEstadoAnteriorId()),
                estadoNombres.get(e.getEstadoNuevoId()), e.getComentario()));
        }
        for (RqHistorialCambio c : cambios) {
            items.add(new HistorialItemDto("CAMBIO", c.getCreadoEn(), nombres.getOrDefault(c.getUsuarioId(), "?"), c.getCampo(),
                c.getValorAnterior(), c.getValorNuevo(), null));
        }
        items.sort(Comparator.comparing(HistorialItemDto::fecha).reversed());
        return items;
    }

    // ---------------------------------------------------------------- escritura

    @Transactional
    public RqDetalleDto crear(CrearRqRequest req, UsuarioActual actor) {
        validarFechas(req.fechaInicio(), req.fechaFin());
        Estado inicial = flujo.estadoInicial();

        Requerimiento rq = new Requerimiento();
        rq.setCodigo(req.codigo() != null ? reservarCodigoManual(req.codigo()) : siguienteCodigo());
        rq.setTitulo(req.titulo().trim());
        rq.setCliente(resolverCliente(req.clienteId()));
        rq.setHerramientas(resolverHerramientas(req.herramientaIds()));
        rq.setFechaInicio(req.fechaInicio());
        rq.setFechaFin(req.fechaFin());
        rq.setEstadoActual(inicial);
        rq.setCreadoPor(usuarios.getReferenceById(actor.id()));
        rq = rqs.saveAndFlush(rq);

        RqContenido contenido = new RqContenido();
        contenido.setRqId(rq.getId());
        contenidos.save(contenido);

        asignarResponsables(rq.getId(), req.responsableIds() == null ? List.of() : req.responsableIds());
        registrarEstado(rq.getId(), null, inicial.getId(), actor.id(), "Creación del RQ");
        Requerimiento creado = cargar(rq.getId());
        notificador.cambio(creado, "RQ_CREADO", actor.nombre() + " creó " + creado.getCodigo() + " · " + creado.getTitulo(),
            actor, true, List.of());
        return armarDetalle(creado);
    }

    @Transactional
    public RqDetalleDto actualizar(Long id, ActualizarRqRequest req, UsuarioActual actor) {
        Requerimiento rq = cargarParaEscribir(id);
        verificarVersion(req.version(), rq.getVersion());
        validarFechas(req.fechaInicio(), req.fechaFin());

        Cliente cliente = resolverCliente(req.clienteId());
        Set<Herramienta> herramientasNuevas = resolverHerramientas(req.herramientaIds());

        List<String> editados = new ArrayList<>();
        if (cambio(rq.getId(), "titulo", rq.getTitulo(), req.titulo().trim(), actor.id())) editados.add("título");
        if (cambio(rq.getId(), "cliente", nombre(rq.getCliente()), nombre(cliente), actor.id())) editados.add("cliente");
        if (cambio(rq.getId(), "herramientas", nombres(rq.getHerramientas()), nombres(herramientasNuevas), actor.id())) editados.add("herramientas");
        if (cambio(rq.getId(), "fechaInicio", rq.getFechaInicio(), req.fechaInicio(), actor.id())) editados.add("fecha de inicio");
        if (cambio(rq.getId(), "fechaFin", rq.getFechaFin(), req.fechaFin(), actor.id())) editados.add("fecha fin");

        rq.setTitulo(req.titulo().trim());
        rq.setCliente(cliente);
        rq.getHerramientas().clear();
        rq.getHerramientas().addAll(herramientasNuevas);
        rq.setFechaInicio(req.fechaInicio());
        rq.setFechaFin(req.fechaFin());
        rqs.saveAndFlush(rq);
        if (!editados.isEmpty()) {
            notificador.cambio(rq, "RQ_EDITADO", actor.nombre() + " editó " + rq.getCodigo() + " (" + String.join(", ", editados) + ")",
                actor, true, List.of());
        }
        return armarDetalle(rq);
    }

    @Transactional
    public RqDetalleDto guardarContenido(Long id, ContenidoRequest req, UsuarioActual actor) {
        Requerimiento rq = cargarParaEscribir(id);
        RqContenido c = contenidos.findById(id).orElseGet(() -> {
            RqContenido nuevo = new RqContenido();
            nuevo.setRqId(id);
            return nuevo;
        });
        if (c.getVersion() != null) verificarVersion(req.version(), c.getVersion());
        c.setContenido(req.contenido());
        c.setResumenTexto(TextoPlano.extracto(req.contenido(), LARGO_EXTRACTO));
        c.setActualizadoPor(actor.id());
        contenidos.saveAndFlush(c);
        rq.setActualizadoEn(Instant.now()); // el RQ "se movió": sube en el orden por actualización
        return armarDetalle(rq);
    }

    @Transactional
    public RqDetalleDto reemplazarResponsables(Long id, List<Long> usuarioIds, UsuarioActual actor) {
        Requerimiento rq = cargarParaEscribir(id);
        String antes = nombresResponsables(id);
        Set<Long> nuevos = asignarResponsables(id, usuarioIds);
        String despues = nombresResponsables(id);
        if (cambio(id, "responsables", antes, despues, actor.id())) {
            notificador.cambio(rq, "RESPONSABLES", actor.nombre() + " actualizó los responsables de " + rq.getCodigo(), actor, true, nuevos);
        }
        rq.setActualizadoEn(Instant.now());
        return armarDetalle(rq);
    }

    @Transactional
    public RqDetalleDto transicionar(Long id, TransicionRequest req, UsuarioActual actor) {
        Requerimiento rq = cargarParaEscribir(id);
        Estado origen = rq.getEstadoActual();
        Estado destino = flujo.estado(req.estadoDestinoId());
        flujo.validarTransicion(origen, destino, actor.roles());

        rq.setEstadoActual(destino);
        // Al terminar se fija la fecha fin si no existía; al reabrir se limpia para que la duración vuelva a correr.
        if (destino.isEsFinal() && rq.getFechaFin() == null) {
            // Nunca antes del inicio (un RQ con inicio a futuro se cierra el mismo día de inicio).
            LocalDate hoy = LocalDate.now();
            rq.setFechaFin(rq.getFechaInicio() != null && hoy.isBefore(rq.getFechaInicio()) ? rq.getFechaInicio() : hoy);
        } else if (origen.isEsFinal() && !destino.isEsFinal()) {
            rq.setFechaFin(null);
        }
        rqs.saveAndFlush(rq);
        registrarEstado(id, origen.getId(), destino.getId(), actor.id(), req.comentario());
        String nota = req.comentario() == null || req.comentario().isBlank() ? "" : " — «" + req.comentario().trim() + "»";
        notificador.cambio(rq, "ESTADO", actor.nombre() + " movió " + rq.getCodigo() + " de " + origen.getNombre()
            + " a " + destino.getNombre() + nota, actor, true, List.of());
        return armarDetalle(rq);
    }

    private static final java.util.regex.Pattern PORTADA_URL = java.util.regex.Pattern.compile(
        "^/api/imagenes/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");
    private static final java.util.regex.Pattern PORTADA_COLOR = java.util.regex.Pattern.compile("^#[0-9A-Fa-f]{6}$");

    /** Portada de la tarjeta (estilo Trello): una imagen subida o un color sólido; ambos nulos = sin portada. */
    @Transactional
    public RqDetalleDto cambiarPortada(Long id, PortadaRequest req, UsuarioActual actor) {
        Requerimiento rq = cargarParaEscribir(id);
        String url = req.url() == null || req.url().isBlank() ? null : req.url().trim();
        String color = req.color() == null || req.color().isBlank() ? null : req.color().trim();
        if (url != null && !PORTADA_URL.matcher(url).matches()) throw NegocioException.invalido("PORTADA_INVALIDA", "La imagen de portada no es válida");
        if (color != null && !PORTADA_COLOR.matcher(color).matches()) throw NegocioException.invalido("PORTADA_INVALIDA", "El color de portada no es válido");
        rq.setPortadaUrl(url);
        rq.setPortadaColor(url != null ? null : color); // la imagen manda sobre el color
        notificador.cambio(rq, "PORTADA", actor.nombre() + " cambió la portada de " + rq.getCodigo(), actor, false, List.of());
        return armarDetalle(rq);
    }

    @Transactional
    public void eliminar(Long id, UsuarioActual actor) {
        Requerimiento rq = cargarParaEscribir(id);
        rq.setEliminadoEn(Instant.now());
        solicitudes.cerrarPendientes(rq.getId(), actor.id(), Instant.now());
        notificador.cambio(rq, "RQ_ELIMINADO", actor.nombre() + " eliminó " + rq.getCodigo(), actor, true, List.of());
    }

    // ------------------------------------------------------------------ helpers

    Requerimiento cargarParaEscribir(Long id) {
        return rqs.buscarParaEscribir(id).orElseThrow(() -> NegocioException.noEncontrado("Requerimiento", id));
    }

    Requerimiento cargar(Long id) {
        return rqs.buscarActivo(id).orElseThrow(() -> NegocioException.noEncontrado("Requerimiento", id));
    }

    private String siguienteCodigo() {
        Contador c = contadores.bloquear(CONTADOR_RQ).orElseThrow(() -> new IllegalStateException("Falta el contador RQ"));
        c.setValor(c.getValor() + 1);
        return formatoCodigo(c.getValor());
    }

    /** Código dado a mano (migración desde Smartsheet): debe ser único y adelanta el contador si hace falta. */
    private String reservarCodigoManual(String codigo) {
        if (rqs.existsByCodigo(codigo)) {
            throw NegocioException.conflicto("CODIGO_DUPLICADO", "Ya existe el requerimiento " + codigo);
        }
        Contador c = contadores.bloquear(CONTADOR_RQ).orElseThrow(() -> new IllegalStateException("Falta el contador RQ"));
        long numero = Long.parseLong(codigo.substring(4));
        if (numero > c.getValor()) c.setValor(numero);
        return codigo;
    }

    static String formatoCodigo(long numero) {
        return String.format("RQEC%07d", numero);
    }

    private static void validarFechas(LocalDate inicio, LocalDate fin) {
        if (inicio != null && fin != null && fin.isBefore(inicio)) {
            throw NegocioException.invalido("FECHAS_INVALIDAS", "La fecha fin no puede ser anterior a la fecha de inicio");
        }
    }

    private static void verificarVersion(Long recibida, Long actual) {
        if (recibida != null && !recibida.equals(actual)) {
            throw NegocioException.conflicto("CONFLICTO_VERSION",
                "Alguien más modificó este registro. Recarga e inténtalo de nuevo.");
        }
    }

    private Cliente resolverCliente(Integer id) {
        if (id == null) return null;
        return clientes.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Cliente", id));
    }

    private Set<Herramienta> resolverHerramientas(List<Integer> ids) {
        if (ids == null || ids.isEmpty()) return new LinkedHashSet<>();
        Set<Integer> unicos = new LinkedHashSet<>(ids);
        List<Herramienta> encontradas = herramientas.findAllById(unicos);
        if (encontradas.size() != unicos.size()) {
            throw NegocioException.invalido("HERRAMIENTA_INVALIDA", "Alguna de las herramientas no existe");
        }
        encontradas.sort(Comparator.comparing(Herramienta::getNombre));
        return new LinkedHashSet<>(encontradas);
    }

    /** @return ids de los usuarios recién asignados (no estaban antes) */
    private Set<Long> asignarResponsables(Long rqId, List<Long> usuarioIds) {
        Set<Long> unicos = new LinkedHashSet<>(usuarioIds);
        List<Usuario> encontrados = unicos.isEmpty() ? List.of() : usuarios.findByIdIn(unicos);
        if (encontrados.size() != unicos.size()) {
            throw NegocioException.invalido("RESPONSABLE_INVALIDO", "Alguno de los responsables no existe");
        }
        if (encontrados.stream().anyMatch(u -> !u.isActivo())) {
            throw NegocioException.invalido("RESPONSABLE_INACTIVO", "No se puede asignar un usuario desactivado");
        }
        // Diferencial: borra los que salen y agrega los nuevos (sin borrado masivo, que dejaría el contexto de persistencia desfasado).
        List<RqResponsable> actuales = responsables.buscarPorRqs(List.of(rqId));
        Set<Long> yaAsignados = new HashSet<>();
        for (RqResponsable r : actuales) {
            if (unicos.contains(r.getUsuarioId())) yaAsignados.add(r.getUsuarioId());
            else responsables.delete(r);
        }
        Map<Long, Usuario> porId = encontrados.stream().collect(Collectors.toMap(Usuario::getId, u -> u));
        Set<Long> nuevos = new LinkedHashSet<>();
        for (Long uid : unicos) {
            if (yaAsignados.contains(uid)) continue;
            nuevos.add(uid);
            RqResponsable r = new RqResponsable();
            r.setRqId(rqId);
            r.setUsuarioId(uid);
            r.setUsuario(porId.get(uid));
            responsables.save(r);
        }
        responsables.flush();
        return nuevos;
    }

    private String nombresResponsables(Long rqId) {
        String texto = responsables.buscarPorRqs(List.of(rqId)).stream()
            .map(r -> r.getUsuario().getNombre()).sorted().collect(Collectors.joining(", "));
        return texto.isEmpty() ? null : texto;
    }

    private void registrarEstado(Long rqId, Integer anterior, Integer nuevo, Long usuarioId, String comentario) {
        RqHistorialEstado h = new RqHistorialEstado();
        h.setRqId(rqId);
        h.setEstadoAnteriorId(anterior);
        h.setEstadoNuevoId(nuevo);
        h.setUsuarioId(usuarioId);
        h.setComentario(comentario == null || comentario.isBlank() ? null : comentario.trim());
        histEstados.save(h);
    }

    private boolean cambio(Long rqId, String campo, Object antes, Object despues, Long usuarioId) {
        String a = antes == null ? null : antes.toString();
        String d = despues == null ? null : despues.toString();
        if (Objects.equals(a, d)) return false;
        RqHistorialCambio h = new RqHistorialCambio();
        h.setRqId(rqId);
        h.setCampo(campo);
        h.setValorAnterior(recortar(a));
        h.setValorNuevo(recortar(d));
        h.setUsuarioId(usuarioId);
        histCambios.save(h);
        return true;
    }

    private static String recortar(String s) {
        return s != null && s.length() > 500 ? s.substring(0, 497) + "..." : s;
    }

    private static String nombre(Cliente c) { return c == null ? null : c.getNombre(); }

    private static String nombres(Set<Herramienta> hs) {
        if (hs == null || hs.isEmpty()) return null;
        return hs.stream().map(Herramienta::getNombre).sorted().collect(Collectors.joining(", "));
    }

    // ------------------------------------------------------------- armado de DTOs

    private Map<Long, List<ResponsableDto>> responsablesDe(List<Requerimiento> lista) {
        if (lista.isEmpty()) return Map.of();
        List<Long> ids = lista.stream().map(Requerimiento::getId).toList();
        return responsables.buscarPorRqs(ids).stream().collect(Collectors.groupingBy(RqResponsable::getRqId,
            Collectors.mapping(r -> new ResponsableDto(r.getUsuarioId(), r.getUsuario().getNombre(),
                r.getUsuario().getCorreo(), r.getRolEnRq()), Collectors.toList())));
    }

    /** Extracto, adjuntos, comentarios y checklist de varios RQs con 4 consultas agrupadas (sin N+1). */
    private Map<Long, Extras> extrasDe(List<Requerimiento> lista) {
        if (lista.isEmpty()) return Map.of();
        List<Long> ids = lista.stream().map(Requerimiento::getId).toList();
        Map<Long, String> extractos = new HashMap<>();
        for (Object[] f : contenidos.extractos(ids)) extractos.put((Long) f[0], (String) f[1]);
        Map<Long, Integer> adj = contar(adjuntos.contarPorRq(ids, AdjuntoRq.Tipo.ADJUNTO));
        Map<Long, Integer> com = contar(comentarios.contarPorRq(ids));
        Map<Long, int[]> chk = new HashMap<>();
        for (Object[] f : checklist.contarPorRq(ids)) {
            chk.put((Long) f[0], new int[]{((Number) f[1]).intValue(), f[2] == null ? 0 : ((Number) f[2]).intValue()});
        }
        Map<Long, Extras> res = new HashMap<>();
        for (Long id : ids) {
            int[] c = chk.getOrDefault(id, new int[]{0, 0});
            res.put(id, new Extras(extractos.get(id), adj.getOrDefault(id, 0), com.getOrDefault(id, 0), c[0], c[1]));
        }
        return res;
    }

    private static Map<Long, Integer> contar(List<Object[]> filas) {
        Map<Long, Integer> m = new HashMap<>();
        for (Object[] f : filas) m.put((Long) f[0], ((Number) f[1]).intValue());
        return m;
    }

    private List<RqResumenDto> resumenes(List<Requerimiento> lista) {
        Map<Long, List<ResponsableDto>> resp = responsablesDe(lista);
        Map<Long, Extras> extras = extrasDe(lista);
        return lista.stream()
            .map(r -> resumen(r, resp.getOrDefault(r.getId(), List.of()), extras.getOrDefault(r.getId(), Extras.VACIO)))
            .toList();
    }

    private RqDetalleDto armarDetalle(Requerimiento rq) {
        RqResumenDto resumen = resumenes(List.of(rq)).get(0);
        RqContenido c = contenidos.findById(rq.getId()).orElse(null);
        return new RqDetalleDto(resumen, c == null ? null : c.getContenido(),
            c == null ? null : c.getVersion(), rq.getCreadoPor().getNombre());
    }

    private RqResumenDto resumen(Requerimiento r, List<ResponsableDto> resp, Extras x) {
        Estado e = r.getEstadoActual();
        List<IdNombre> herr = r.getHerramientas().stream()
            .sorted(Comparator.comparing(Herramienta::getNombre))
            .map(h -> new IdNombre(h.getId(), h.getNombre())).toList();
        return new RqResumenDto(r.getId(), r.getCodigo(), r.getTitulo(),
            r.getCliente() == null ? null : new IdNombre(r.getCliente().getId(), r.getCliente().getNombre()),
            herr,
            new EstadoDto(e.getId(), e.getCodigo(), e.getNombre(), e.getOrden(), e.getColor(), e.isEsInicial(), e.isEsFinal()),
            r.getFechaInicio(), r.getFechaFin(), r.duracionDias(), r.getFechaFin() == null && r.getFechaInicio() != null,
            resp, x.extracto(), x.adjuntos(), x.comentarios(), x.checklistTotal(), x.checklistHechos(),
            r.getPortadaUrl(), r.getPortadaColor(), r.getVersion(), r.getCreadoEn(), r.getActualizadoEn());
    }
}
