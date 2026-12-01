package com.gestorrq.notificacion;

import java.util.Set;

/**
 * Algo cambió en un RQ. Se publica dentro de la transacción y se entrega a los navegadores
 * conectados SOLO después del commit (ver EventosEnVivo), para que nadie reciba el aviso de un cambio que se revirtió.
 *
 * @param destinatarios usuarios involucrados que además reciben una notificación (campana); el resto solo refresca su vista.
 */
public record EventoRq(String tipo, Long rqId, String codigo, Long actorId, String actor, String mensaje,
                       Set<Long> destinatarios) {}
