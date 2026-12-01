package com.gestorrq.rq;

import com.gestorrq.comun.NegocioException;
import com.gestorrq.notificacion.NotificadorRq;
import com.gestorrq.rq.Repositorios.ChecklistRepository;
import com.gestorrq.rq.Repositorios.ComentarioRepository;
import com.gestorrq.rq.Repositorios.RequerimientoRepository;
import com.gestorrq.rq.RqDtos.ChecklistItemDto;
import com.gestorrq.rq.RqDtos.ComentarioDto;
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

/** Comentarios y checklist de un RQ. */
@Service
public class RqExtrasService {

    private static final Set<String> EDITORES = Set.of("ADMIN", "ANALISTA", "DESARROLLADOR");

    private final RequerimientoRepository rqs;
    private final ComentarioRepository comentarios;
    private final ChecklistRepository checklist;
    private final UsuarioRepository usuarios;
    private final NotificadorRq notificador;

    public RqExtrasService(RequerimientoRepository rqs, ComentarioRepository comentarios,
                           ChecklistRepository checklist, UsuarioRepository usuarios, NotificadorRq notificador) {
        this.rqs = rqs;
        this.comentarios = comentarios;
        this.checklist = checklist;
        this.usuarios = usuarios;
        this.notificador = notificador;
    }

    // ---------------------------------------------------------------- comentarios

    @Transactional(readOnly = true)
    public List<ComentarioDto> comentarios(Long rqId) {
        exigirRq(rqId);
        List<RqComentario> lista = comentarios.findByRqIdAndEliminadoEnIsNullOrderByCreadoEnAsc(rqId);
        Map<Long, String> nombres = usuarios.findByIdIn(lista.stream().map(RqComentario::getUsuarioId).collect(Collectors.toSet()))
            .stream().collect(Collectors.toMap(Usuario::getId, Usuario::getNombre));
        return lista.stream()
            .map(c -> new ComentarioDto(c.getId(), c.getUsuarioId(), nombres.getOrDefault(c.getUsuarioId(), "?"), c.getTexto(), c.getCreadoEn()))
            .toList();
    }

    @Transactional
    public ComentarioDto comentar(Long rqId, String texto, UsuarioActual actor) {
        Requerimiento rq = rqs.buscarActivo(rqId).orElseThrow(() -> NegocioException.noEncontrado("Requerimiento", rqId));
        RqComentario c = new RqComentario();
        c.setRqId(rqId);
        c.setUsuarioId(actor.id());
        c.setTexto(texto.trim());
        c = comentarios.saveAndFlush(c);
        notificador.cambio(rq, "COMENTARIO", actor.nombre() + " comentó en " + rq.getCodigo(), actor, true, List.of());
        return new ComentarioDto(c.getId(), actor.id(), actor.nombre(), c.getTexto(), c.getCreadoEn());
    }

    @Transactional
    public void borrarComentario(Long id, UsuarioActual actor) {
        RqComentario c = comentarios.findByIdAndEliminadoEnIsNull(id).orElseThrow(() -> NegocioException.noEncontrado("Comentario", id));
        if (!actor.esAdmin() && !c.getUsuarioId().equals(actor.id())) {
            throw NegocioException.prohibido("Solo el autor o un administrador puede borrar el comentario");
        }
        c.setEliminadoEn(Instant.now());
    }

    // ------------------------------------------------------------------ checklist

    @Transactional(readOnly = true)
    public List<ChecklistItemDto> checklist(Long rqId) {
        exigirRq(rqId);
        return checklist.findByRqIdOrderByOrdenAscIdAsc(rqId).stream().map(RqExtrasService::dto).toList();
    }

    @Transactional
    public ChecklistItemDto agregarItem(Long rqId, String texto, UsuarioActual actor) {
        exigirEditor(actor);
        exigirRq(rqId);
        if (texto == null || texto.isBlank()) throw NegocioException.invalido("TEXTO_REQUERIDO", "El texto del ítem es obligatorio");
        RqChecklistItem item = new RqChecklistItem();
        item.setRqId(rqId);
        item.setTexto(texto.trim());
        item.setOrden(checklist.maxOrden(rqId) + 1);
        return dto(checklist.saveAndFlush(item));
    }

    /** Marcar/desmarcar lo puede hacer cualquier rol (QA valida); cambiar el texto, solo quien edita. */
    @Transactional
    public ChecklistItemDto actualizarItem(Long id, String texto, Boolean hecho, UsuarioActual actor) {
        RqChecklistItem item = checklist.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Ítem", id));
        boolean cambiaHecho = hecho != null && hecho != item.isHecho();
        if (texto != null) {
            exigirEditor(actor);
            if (texto.isBlank()) throw NegocioException.invalido("TEXTO_REQUERIDO", "El texto del ítem es obligatorio");
            item.setTexto(texto.trim());
        }
        if (hecho != null && hecho != item.isHecho()) {
            item.setHecho(hecho);
            item.setCompletadoPor(hecho ? actor.id() : null);
        }
        if (cambiaHecho) { // solo refresco en vivo (sin notificación): es un cambio menor y frecuente
            rqs.buscarActivo(item.getRqId()).ifPresent(rq ->
                notificador.cambio(rq, "CHECKLIST", actor.nombre() + " actualizó el checklist de " + rq.getCodigo(), actor, false, List.of()));
        }
        return dto(item);
    }

    @Transactional
    public void borrarItem(Long id, UsuarioActual actor) {
        exigirEditor(actor);
        RqChecklistItem item = checklist.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Ítem", id));
        checklist.delete(item);
    }

    private void exigirEditor(UsuarioActual actor) {
        if (actor.roles().stream().noneMatch(EDITORES::contains)) {
            throw NegocioException.prohibido("Tu rol no permite modificar el checklist");
        }
    }

    private void exigirRq(Long rqId) {
        if (rqs.buscarActivo(rqId).isEmpty()) throw NegocioException.noEncontrado("Requerimiento", rqId);
    }

    private static ChecklistItemDto dto(RqChecklistItem i) {
        return new ChecklistItemDto(i.getId(), i.getTexto(), i.isHecho(), i.getOrden());
    }
}
