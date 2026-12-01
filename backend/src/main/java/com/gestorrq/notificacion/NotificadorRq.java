package com.gestorrq.notificacion;

import com.gestorrq.rq.Repositorios.ResponsableRepository;
import com.gestorrq.rq.RqResponsable;
import com.gestorrq.rq.Requerimiento;
import com.gestorrq.seguridad.UsuarioActual;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Component;

import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Punto único para avisar de cambios en un RQ: registra la actividad, guarda la notificación de los involucrados
 * (si corresponde) y publica el evento en vivo. Debe llamarse DENTRO de la transacción del cambio.
 */
@Component
public class NotificadorRq {

    private final NotificacionRepository notificaciones;
    private final ActividadRepository actividad;
    private final ResponsableRepository responsables;
    private final ApplicationEventPublisher publicador;

    public NotificadorRq(NotificacionRepository notificaciones, ActividadRepository actividad,
                         ResponsableRepository responsables, ApplicationEventPublisher publicador) {
        this.notificaciones = notificaciones;
        this.actividad = actividad;
        this.responsables = responsables;
        this.publicador = publicador;
    }

    /**
     * @param persistente true = además de refrescar pantallas, deja una notificación en la campana de los involucrados
     *                    (responsables + creador, menos quien hizo el cambio)
     * @param extra       destinatarios adicionales (ej. el recién asignado como responsable)
     */
    public void cambio(Requerimiento rq, String tipo, String mensaje, UsuarioActual actor, boolean persistente, Collection<Long> extra) {
        Set<Long> destinatarios = new LinkedHashSet<>();
        if (persistente) {
            List<RqResponsable> actuales = responsables.buscarPorRqs(List.of(rq.getId()));
            actuales.forEach(r -> destinatarios.add(r.getUsuarioId()));
            destinatarios.add(rq.getCreadoPor().getId());
            if (extra != null) destinatarios.addAll(extra);
            destinatarios.remove(actor.id());
        }
        emitir(rq, tipo, mensaje, actor, destinatarios, persistente);
    }

    /** Avisa EXACTAMENTE a estos usuarios (ej. los administradores ante una solicitud de eliminación). */
    public void avisar(Requerimiento rq, String tipo, String mensaje, UsuarioActual actor, Collection<Long> destinatarios) {
        Set<Long> ids = new LinkedHashSet<>(destinatarios);
        ids.remove(actor.id());
        emitir(rq, tipo, mensaje, actor, ids, true);
    }

    private void emitir(Requerimiento rq, String tipo, String mensaje, UsuarioActual actor, Set<Long> destinatarios, boolean persistir) {
        Actividad a = new Actividad();
        a.setRqId(rq.getId());
        a.setTipo(tipo);
        a.setMensaje(recortar(mensaje));
        a.setActorId(actor.id());
        actividad.save(a);

        if (persistir) {
            for (Long uid : destinatarios) {
                Notificacion n = new Notificacion();
                n.setUsuarioId(uid);
                n.setRqId(rq.getId());
                n.setTipo(tipo);
                n.setMensaje(recortar(mensaje));
                n.setActorId(actor.id());
                notificaciones.save(n);
            }
        }
        publicador.publishEvent(new EventoRq(tipo, rq.getId(), rq.getCodigo(), actor.id(), actor.nombre(), mensaje, destinatarios));
    }

    private static String recortar(String s) {
        return s.length() > 400 ? s.substring(0, 397) + "..." : s;
    }
}
