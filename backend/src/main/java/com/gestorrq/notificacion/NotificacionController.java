package com.gestorrq.notificacion;

import com.gestorrq.seguridad.UsuarioActual;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api")
public class NotificacionController {

    public record NotificacionDto(Long id, Long rqId, String tipo, String mensaje, boolean leida, Instant creadoEn) {}

    public record ActividadDto(Long id, Long rqId, String tipo, String mensaje, Instant creadoEn) {}

    private final NotificacionRepository repo;
    private final ActividadRepository actividad;
    private final EventosEnVivo eventos;

    public NotificacionController(NotificacionRepository repo, ActividadRepository actividad, EventosEnVivo eventos) {
        this.repo = repo;
        this.actividad = actividad;
        this.eventos = eventos;
    }

    /** Todo lo que pasa en la plataforma (incluidos tus propios cambios), del más reciente al más antiguo. */
    @GetMapping("/actividad")
    @Transactional(readOnly = true)
    public List<ActividadDto> actividad(@RequestParam(defaultValue = "40") int limite) {
        return actividad.findAllByOrderByCreadoEnDescIdDesc(PageRequest.of(0, Math.min(Math.max(limite, 1), 100)))
            .stream().map(a -> new ActividadDto(a.getId(), a.getRqId(), a.getTipo(), a.getMensaje(), a.getCreadoEn())).toList();
    }

    /** Flujo de eventos en vivo. El navegador lo abre con fetch (para poder enviar el Bearer). */
    @GetMapping(path = "/eventos", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter eventos() {
        return eventos.suscribir(UsuarioActual.actual().id());
    }

    @GetMapping("/notificaciones")
    @Transactional(readOnly = true)
    public List<NotificacionDto> listar(@RequestParam(defaultValue = "30") int limite) {
        return repo.findByUsuarioIdOrderByCreadoEnDescIdDesc(UsuarioActual.actual().id(), PageRequest.of(0, Math.min(Math.max(limite, 1), 100)))
            .stream().map(n -> new NotificacionDto(n.getId(), n.getRqId(), n.getTipo(), n.getMensaje(), n.isLeida(), n.getCreadoEn())).toList();
    }

    @GetMapping("/notificaciones/no-leidas")
    public Map<String, Long> noLeidas() {
        return Map.of("cantidad", repo.countByUsuarioIdAndLeidaFalse(UsuarioActual.actual().id()));
    }

    @PostMapping("/notificaciones/{id}/leida")
    @Transactional
    public ResponseEntity<Void> leida(@PathVariable Long id) {
        repo.marcarLeida(id, UsuarioActual.actual().id());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/notificaciones/leer-todas")
    @Transactional
    public ResponseEntity<Void> leerTodas() {
        repo.marcarTodasLeidas(UsuarioActual.actual().id());
        return ResponseEntity.noContent().build();
    }
}
