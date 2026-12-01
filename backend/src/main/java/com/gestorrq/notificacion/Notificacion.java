package com.gestorrq.notificacion;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

@Entity
@Table(name = "notificaciones")
@Getter
@Setter
public class Notificacion {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "usuario_id", nullable = false)
    private Long usuarioId;

    @Column(name = "rq_id")
    private Long rqId;

    @Column(nullable = false, length = 30)
    private String tipo;

    @Column(nullable = false, length = 400)
    private String mensaje;

    @Column(name = "actor_id")
    private Long actorId;

    @Column(nullable = false)
    private boolean leida;

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private Instant creadoEn;
}
