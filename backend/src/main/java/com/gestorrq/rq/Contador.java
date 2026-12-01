package com.gestorrq.rq;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Entity
@Table(name = "contadores")
@Getter
@Setter
public class Contador {
    @Id
    @Column(length = 40)
    private String nombre;

    @Column(nullable = false)
    private long valor;
}
