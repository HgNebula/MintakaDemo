package com.gestorrq.adjunto;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

@Entity
@Table(name = "adjuntos_rq")
@Getter
@Setter
public class AdjuntoRq {

    public enum Tipo { ADJUNTO, IMAGEN_EDITOR }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Null en imágenes sueltas (fondos, portadas, imágenes de páginas). */
    @Column(name = "rq_id")
    private Long rqId;

    @Column(name = "nombre_archivo", nullable = false)
    private String nombreArchivo;

    @Column(name = "clave_almacenamiento", nullable = false, unique = true, length = 120)
    private String claveAlmacenamiento;

    @Column(name = "tipo_mime", nullable = false, length = 150)
    private String tipoMime;

    @Column(name = "tamano_bytes", nullable = false)
    private long tamanoBytes;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Tipo tipo = Tipo.ADJUNTO;

    @Column(name = "subido_por", nullable = false)
    private Long subidoPor;

    @Column(name = "eliminado_en")
    private Instant eliminadoEn;

    @CreationTimestamp
    @Column(name = "creado_en", nullable = false, updatable = false)
    private Instant creadoEn;
}
