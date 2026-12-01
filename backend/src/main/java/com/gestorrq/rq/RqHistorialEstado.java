package com.gestorrq.rq;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

@Entity
@Table(name = "rq_historial_estados")
@Getter
@Setter
public class RqHistorialEstado {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "rq_id", nullable = false)
    private Long rqId;

    @Column(name = "estado_anterior_id")
    private Integer estadoAnteriorId;

    @Column(name = "estado_nuevo_id", nullable = false)
    private Integer estadoNuevoId;

    @Column(name = "usuario_id", nullable = false)
    private Long usuarioId;

    @Column(length = 500)
    private String comentario;

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private Instant creadoEn;
}
