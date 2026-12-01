package com.gestorrq.eliminacion;

import com.gestorrq.adjunto.AdjuntoRepository;
import com.gestorrq.adjunto.AdjuntoRq;
import com.gestorrq.comun.NegocioException;
import com.gestorrq.eliminacion.SolicitudEliminacion.Estado;
import com.gestorrq.notificacion.NotificadorRq;
import com.gestorrq.pagina.PaginaRepository;
import com.gestorrq.rq.Repositorios.*;
import com.gestorrq.rq.Requerimiento;
import com.gestorrq.rq.RqService;
import com.gestorrq.seguridad.UsuarioActual;
import com.gestorrq.usuario.Usuario;
import com.gestorrq.usuario.UsuarioRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/** Flujo de eliminación de RQs: solicitud → aprobación del admin (con resumen de lo que se pierde) → papelera → restauración. */
@Service
public class EliminacionService {

    public record ImpactoDto(Long rqId, String codigo, String titulo, boolean tieneEspecificacion, String extracto,
                             int notas, List<String> tituloNotas, int adjuntos, int comentarios,
                             int checklistTotal, int checklistHechos, int responsables, boolean solicitudPendiente) {}

    public record SolicitudDto(Long id, Long rqId, String rqCodigo, String rqTitulo, String solicitante, String motivo,
                               Estado estado, String resueltoPor, String comentarioAdmin, Instant creadoEn, Instant resueltoEn) {}

    public record EliminadoDto(Long id, String codigo, String titulo, String estado, Instant eliminadoEn) {}

    private final SolicitudRepository solicitudes;
    private final RequerimientoRepository rqs;
    private final ContenidoRepository contenidos;
    private final ComentarioRepository comentarios;
    private final ChecklistRepository checklist;
    private final ResponsableRepository responsables;
    private final AdjuntoRepository adjuntos;
    private final PaginaRepository paginas;
    private final UsuarioRepository usuarios;
    private final NotificadorRq notificador;
    private final RqService rqService;

    public EliminacionService(SolicitudRepository solicitudes, RequerimientoRepository rqs, ContenidoRepository contenidos,
                              ComentarioRepository comentarios, ChecklistRepository checklist, ResponsableRepository responsables,
                              AdjuntoRepository adjuntos, PaginaRepository paginas, UsuarioRepository usuarios,
                              NotificadorRq notificador, RqService rqService) {
        this.solicitudes = solicitudes;
        this.rqs = rqs;
        this.contenidos = contenidos;
        this.comentarios = comentarios;
        this.checklist = checklist;
        this.responsables = responsables;
        this.adjuntos = adjuntos;
        this.paginas = paginas;
        this.usuarios = usuarios;
        this.notificador = notificador;
        this.rqService = rqService;
    }

    /** Qué documentación y actividad tiene el RQ: lo que el admin debe ver antes de confirmar. */
    @Transactional(readOnly = true)
    public ImpactoDto impacto(Long rqId) {
        Requerimiento rq = rqs.buscarActivo(rqId).orElseThrow(() -> NegocioException.noEncontrado("Requerimiento", rqId));
        String extracto = null;
        for (Object[] f : contenidos.extractos(List.of(rqId))) extracto = (String) f[1];
        var notas = paginas.findByRqIdAndEliminadoEnIsNullOrderByActualizadoEnDesc(rqId);
        int adj = primero(adjuntos.contarPorRq(List.of(rqId), AdjuntoRq.Tipo.ADJUNTO));
        int com = primero(comentarios.contarPorRq(List.of(rqId)));
        int total = 0, hechos = 0;
        for (Object[] f : checklist.contarPorRq(List.of(rqId))) {
            total = ((Number) f[1]).intValue();
            hechos = f[2] == null ? 0 : ((Number) f[2]).intValue();
        }
        return new ImpactoDto(rqId, rq.getCodigo(), rq.getTitulo(), extracto != null && !extracto.isBlank(), extracto,
            notas.size(), notas.stream().map(p -> (p.getIcono() == null ? "" : p.getIcono() + " ") + p.getTitulo()).limit(10).toList(),
            adj, com, total, hechos, responsables.buscarPorRqs(List.of(rqId)).size(),
            solicitudes.existsByRqIdAndEstado(rqId, Estado.PENDIENTE));
    }

    @Transactional
    public SolicitudDto solicitar(Long rqId, String motivo, UsuarioActual actor) {
        if (actor.esAdmin()) {
            throw NegocioException.invalido("ES_ADMIN", "Como administrador puedes eliminar el RQ directamente");
        }
        if (motivo == null || motivo.isBlank()) throw NegocioException.invalido("MOTIVO_REQUERIDO", "Indica el motivo de la eliminación");
        Requerimiento rq = rqs.buscarActivo(rqId).orElseThrow(() -> NegocioException.noEncontrado("Requerimiento", rqId));
        if (solicitudes.existsByRqIdAndEstado(rqId, Estado.PENDIENTE)) {
            throw NegocioException.conflicto("SOLICITUD_PENDIENTE", "Ya hay una solicitud de eliminación pendiente para este RQ");
        }
        SolicitudEliminacion s = new SolicitudEliminacion();
        s.setRqId(rqId);
        s.setSolicitanteId(actor.id());
        s.setMotivo(motivo.trim().length() > 500 ? motivo.trim().substring(0, 500) : motivo.trim());
        s = solicitudes.saveAndFlush(s);
        notificador.avisar(rq, "SOLICITUD_ELIMINACION", actor.nombre() + " solicitó eliminar " + rq.getCodigo() + ": " + s.getMotivo(),
            actor, idsAdmin());
        return dtos(List.of(s)).get(0);
    }

    @Transactional(readOnly = true)
    public List<SolicitudDto> listar(Estado estado) {
        var lista = estado == Estado.PENDIENTE ? solicitudes.findByEstadoOrderByCreadoEnDesc(Estado.PENDIENTE)
            : solicitudes.findTop50ByEstadoNotOrderByResueltoEnDesc(Estado.PENDIENTE);
        return dtos(lista);
    }

    @Transactional
    public SolicitudDto aprobar(Long id, String comentario, UsuarioActual admin) {
        SolicitudEliminacion s = pendiente(id);
        Requerimiento rq = rqs.findById(s.getRqId()).orElseThrow();
        s.setEstado(Estado.APROBADA);
        s.setResueltoPor(admin.id());
        s.setResueltoEn(Instant.now());
        s.setComentarioAdmin(recortar(comentario));
        if (rq.getEliminadoEn() == null) rqService.eliminar(rq.getId(), admin);
        notificador.avisar(rq, "SOLICITUD_RESUELTA", admin.nombre() + " aprobó tu solicitud: " + rq.getCodigo() + " fue eliminado",
            admin, Set.of(s.getSolicitanteId()));
        return dtos(List.of(s)).get(0);
    }

    @Transactional
    public SolicitudDto rechazar(Long id, String comentario, UsuarioActual admin) {
        SolicitudEliminacion s = pendiente(id);
        Requerimiento rq = rqs.findById(s.getRqId()).orElseThrow();
        s.setEstado(Estado.RECHAZADA);
        s.setResueltoPor(admin.id());
        s.setResueltoEn(Instant.now());
        s.setComentarioAdmin(recortar(comentario));
        String nota = s.getComentarioAdmin() == null ? "" : " — «" + s.getComentarioAdmin() + "»";
        notificador.avisar(rq, "SOLICITUD_RESUELTA", admin.nombre() + " rechazó tu solicitud de eliminar " + rq.getCodigo() + nota,
            admin, Set.of(s.getSolicitanteId()));
        return dtos(List.of(s)).get(0);
    }

    // ------------------------------------------------------------------ papelera

    @Transactional(readOnly = true)
    public List<EliminadoDto> papelera() {
        return rqs.eliminados().stream()
            .map(r -> new EliminadoDto(r.getId(), r.getCodigo(), r.getTitulo(), r.getEstadoActual().getNombre(), r.getEliminadoEn())).toList();
    }

    @Transactional
    public void restaurar(Long id, UsuarioActual admin) {
        Requerimiento rq = rqs.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Requerimiento", id));
        if (rq.getEliminadoEn() == null) throw NegocioException.invalido("NO_ELIMINADO", "El RQ no está en la papelera");
        rq.setEliminadoEn(null);
        notificador.cambio(rq, "RQ_RESTAURADO", admin.nombre() + " restauró " + rq.getCodigo() + " desde la papelera", admin, true, List.of());
    }

    // ------------------------------------------------------------------ helpers

    private SolicitudEliminacion pendiente(Long id) {
        SolicitudEliminacion s = solicitudes.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Solicitud", id));
        if (s.getEstado() != Estado.PENDIENTE) throw NegocioException.conflicto("YA_RESUELTA", "La solicitud ya fue resuelta");
        return s;
    }

    private List<Long> idsAdmin() {
        return usuarios.idsPorRol("ADMIN");
    }

    private static int primero(List<Object[]> filas) {
        return filas.isEmpty() ? 0 : ((Number) filas.get(0)[1]).intValue();
    }

    private static String recortar(String s) {
        if (s == null || s.isBlank()) return null;
        return s.trim().length() > 500 ? s.trim().substring(0, 500) : s.trim();
    }

    private List<SolicitudDto> dtos(List<SolicitudEliminacion> lista) {
        if (lista.isEmpty()) return List.of();
        Map<Long, Requerimiento> rqPorId = rqs.findAllById(lista.stream().map(SolicitudEliminacion::getRqId).collect(Collectors.toSet()))
            .stream().collect(Collectors.toMap(Requerimiento::getId, r -> r));
        Set<Long> uids = lista.stream().flatMap(s -> java.util.stream.Stream.of(s.getSolicitanteId(), s.getResueltoPor()))
            .filter(java.util.Objects::nonNull).collect(Collectors.toSet());
        Map<Long, String> nombres = usuarios.findByIdIn(uids).stream().collect(Collectors.toMap(Usuario::getId, Usuario::getNombre));
        return lista.stream().map(s -> {
            Requerimiento r = rqPorId.get(s.getRqId());
            return new SolicitudDto(s.getId(), s.getRqId(), r == null ? "?" : r.getCodigo(), r == null ? "?" : r.getTitulo(),
                nombres.getOrDefault(s.getSolicitanteId(), "?"), s.getMotivo(), s.getEstado(),
                s.getResueltoPor() == null ? null : nombres.get(s.getResueltoPor()), s.getComentarioAdmin(), s.getCreadoEn(), s.getResueltoEn());
        }).toList();
    }
}
