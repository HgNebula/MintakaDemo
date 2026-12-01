package com.gestorrq.flujo;

import com.gestorrq.comun.Auditable;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "estados")
@Getter
@Setter
public class Estado extends Auditable {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(nullable = false, unique = true, length = 30)
    private String codigo;

    @Column(nullable = false, length = 60)
    private String nombre;

    @Column(nullable = false)
    private int orden;

    @Column(nullable = false, length = 9)
    private String color;

    @Column(name = "es_inicial", nullable = false)
    private boolean esInicial;

    @Column(name = "es_final", nullable = false)
    private boolean esFinal;
}
