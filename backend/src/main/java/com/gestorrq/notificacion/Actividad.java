package com.gestorrq.notificacion;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

/** Bitácora global de eventos (incluye los propios). Alimenta la pestaña "Actividad" de la campana. */
@Entity
@Table(name = "actividad")
@Getter
@Setter
public class Actividad {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "rq_id")
    private Long rqId;

    @Column(nullable = false, length = 30)
    private String tipo;

    @Column(nullable = false, length = 400)
    private String mensaje;

    @Column(name = "actor_id")
    private Long actorId;

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private Instant creadoEn;
}
