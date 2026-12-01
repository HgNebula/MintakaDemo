package com.gestorrq.rq;

import com.gestorrq.usuario.Usuario;
import jakarta.persistence.*;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.time.Instant;
import org.hibernate.annotations.CreationTimestamp;

@Entity
@Table(name = "rq_responsables")
@IdClass(RqResponsable.Pk.class)
@Getter
@Setter
public class RqResponsable {

    @Getter
    @Setter
    @NoArgsConstructor
    @EqualsAndHashCode
    public static class Pk implements Serializable {
        private Long rqId;
        private Long usuarioId;
    }

    @Id
    @Column(name = "rq_id")
    private Long rqId;

    @Id
    @Column(name = "usuario_id")
    private Long usuarioId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "usuario_id", insertable = false, updatable = false)
    private Usuario usuario;

    @Column(name = "rol_en_rq", nullable = false, length = 30)
    private String rolEnRq = "RESPONSABLE";

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private Instant creadoEn;
}
