package com.gestorrq.rq;

import com.gestorrq.catalogo.Cliente;
import com.gestorrq.catalogo.Herramienta;
import com.gestorrq.comun.Auditable;
import com.gestorrq.flujo.Estado;
import com.gestorrq.usuario.Usuario;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashSet;
import java.util.Set;

@Entity
@Table(name = "requerimientos")
@Getter
@Setter
public class Requerimiento extends Auditable {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 20)
    private String codigo;

    @Column(nullable = false)
    private String titulo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "cliente_id")
    private Cliente cliente;

    /** Un RQ puede afectar a varias herramientas (App Web, App Móvil, ambas). */
    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(name = "rq_herramientas",
        joinColumns = @JoinColumn(name = "rq_id"),
        inverseJoinColumns = @JoinColumn(name = "herramienta_id"))
    @BatchSize(size = 100)
    private Set<Herramienta> herramientas = new LinkedHashSet<>();

    @Column(name = "fecha_inicio")
    private LocalDate fechaInicio;

    @Column(name = "fecha_fin")
    private LocalDate fechaFin;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "estado_actual_id")
    private Estado estadoActual;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "creado_por")
    private Usuario creadoPor;

    @Column(name = "portada_url", length = 200)
    private String portadaUrl;

    @Column(name = "portada_color", length = 9)
    private String portadaColor;

    @Version
    private Long version;

    @Column(name = "eliminado_en")
    private Instant eliminadoEn;

    /** Días entre inicio y fin; si aún no hay fin, los transcurridos hasta hoy. Null sin fecha de inicio. */
    public Long duracionDias() {
        if (fechaInicio == null) return null;
        LocalDate hasta = fechaFin != null ? fechaFin : LocalDate.now();
        // Sin fin y con inicio a futuro: aún no corre el reloj (0, nunca negativo).
        return Math.max(0, ChronoUnit.DAYS.between(fechaInicio, hasta));
    }
}
