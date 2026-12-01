package com.gestorrq.rq;

import com.gestorrq.comun.Auditable;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.util.Map;

/** Documento enriquecido (JSON de Tiptap) de un RQ. Con @Version para detectar ediciones simultáneas. */
@Entity
@Table(name = "rq_contenidos")
@Getter
@Setter
public class RqContenido extends Auditable {
    @Id
    @Column(name = "rq_id")
    private Long rqId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(columnDefinition = "json")
    private Map<String, Object> contenido;

    /** Extracto de texto plano (para tarjetas); se recalcula al guardar el documento. */
    @Column(name = "resumen_texto", length = 300)
    private String resumenTexto;

    @Version
    private Long version;

    @Column(name = "actualizado_por")
    private Long actualizadoPor;
}
