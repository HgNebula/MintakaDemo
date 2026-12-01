package com.gestorrq.pagina;

import com.gestorrq.comun.Auditable;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.Map;

/** Página de documentación estilo Notion (documento Tiptap en JSON). */
@Entity
@Table(name = "paginas")
@Getter
@Setter
public class Pagina extends Auditable {

    public enum Ambito { RQ, PRIVADA, COMPARTIDA }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "rq_id")
    private Long rqId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Ambito ambito;

    @Column(nullable = false, length = 200)
    private String titulo;

    @Column(length = 64)
    private String icono;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "json")
    private Map<String, Object> contenido;

    @Column(name = "resumen_texto", length = 300)
    private String resumenTexto;

    @Column(name = "propietario_id", nullable = false)
    private Long propietarioId;

    @Column(name = "actualizado_por")
    private Long actualizadoPor;

    @Version
    private Long version;

    @Column(name = "eliminado_en")
    private Instant eliminadoEn;
}
