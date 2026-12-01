package com.gestorrq.rq;

import com.gestorrq.comun.Auditable;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "rq_checklist")
@Getter
@Setter
public class RqChecklistItem extends Auditable {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "rq_id", nullable = false)
    private Long rqId;

    @Column(nullable = false)
    private String texto;

    @Column(nullable = false)
    private boolean hecho;

    @Column(nullable = false)
    private int orden;

    @Column(name = "completado_por")
    private Long completadoPor;
}
