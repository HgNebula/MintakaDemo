package com.gestorrq.notificacion;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArraySet;

/**
 * Canal de eventos en vivo (Server-Sent Events). Cada navegador abierto mantiene una conexión; cuando alguien cambia
 * un RQ, todos reciben "cambio" (para refrescar su pantalla) y los involucrados además "notificacion".
 *
 * Limitación: el registro de conexiones vive en memoria de ESTA instancia. Con varias instancias del backend
 * habría que añadir un bus (Redis pub/sub, Azure Service Bus…). Para un solo servidor interno basta.
 */
@Component
public class EventosEnVivo {
    private static final Logger log = LoggerFactory.getLogger(EventosEnVivo.class);

    private final Map<Long, Set<SseEmitter>> conexiones = new ConcurrentHashMap<>();

    public SseEmitter suscribir(Long usuarioId) {
        SseEmitter emisor = new SseEmitter(0L); // sin tiempo límite; el cliente reconecta si se corta
        Set<SseEmitter> del = conexiones.computeIfAbsent(usuarioId, k -> new CopyOnWriteArraySet<>());
        del.add(emisor);
        Runnable quitar = () -> {
            del.remove(emisor);
            if (del.isEmpty()) conexiones.remove(usuarioId, del);
        };
        emisor.onCompletion(quitar);
        emisor.onTimeout(quitar);
        emisor.onError(e -> quitar.run());
        enviar(emisor, quitar, "conectado", Map.of("usuarioId", usuarioId));
        return emisor;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void alEvento(EventoRq ev) {
        Map<String, Object> payload = Map.of(
            "tipo", ev.tipo(), "rqId", ev.rqId(), "codigo", ev.codigo(),
            "actorId", ev.actorId(), "actor", ev.actor(), "mensaje", ev.mensaje());
        conexiones.forEach((usuarioId, emisores) -> {
            boolean involucrado = ev.destinatarios().contains(usuarioId);
            for (SseEmitter e : emisores) {
                Runnable quitar = () -> emisores.remove(e);
                enviar(e, quitar, "cambio", payload);
                if (involucrado) enviar(e, quitar, "notificacion", payload);
            }
        });
    }

    /** Latido para que proxies/balanceadores no cierren conexiones inactivas. */
    @Scheduled(fixedDelay = 25_000)
    public void latido() {
        conexiones.forEach((id, emisores) -> emisores.forEach(e -> {
            try {
                e.send(SseEmitter.event().comment("ping"));
            } catch (IOException | IllegalStateException ex) {
                emisores.remove(e);
            }
        }));
    }

    public int conectados() {
        return conexiones.values().stream().mapToInt(Set::size).sum();
    }

    private void enviar(SseEmitter e, Runnable alFallar, String nombre, Object datos) {
        try {
            e.send(SseEmitter.event().name(nombre).data(datos, MediaType.APPLICATION_JSON));
        } catch (IOException | IllegalStateException ex) {
            log.debug("Conexión en vivo cerrada: {}", ex.getMessage());
            alFallar.run();
        }
    }
}
