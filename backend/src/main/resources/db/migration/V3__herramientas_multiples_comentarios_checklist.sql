-- Un RQ puede afectar a varias herramientas (App Web, App Móvil o ambas).
CREATE TABLE rq_herramientas (
    rq_id          BIGINT NOT NULL,
    herramienta_id INT    NOT NULL,
    PRIMARY KEY (rq_id, herramienta_id),
    KEY ix_rqherr_herramienta (herramienta_id),
    CONSTRAINT fk_rqherr_rq          FOREIGN KEY (rq_id)          REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_rqherr_herramienta FOREIGN KEY (herramienta_id) REFERENCES herramientas (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

INSERT INTO rq_herramientas (rq_id, herramienta_id)
SELECT id, herramienta_id FROM requerimientos WHERE herramienta_id IS NOT NULL;

ALTER TABLE requerimientos DROP FOREIGN KEY fk_rq_herramienta;
ALTER TABLE requerimientos DROP INDEX ix_rq_herramienta;
ALTER TABLE requerimientos DROP COLUMN herramienta_id;

-- Nombre visible del estado intermedio
UPDATE estados SET nombre = 'En Calidad' WHERE codigo = 'CALIDAD';

-- Extracto de texto plano del documento, para mostrarlo en las tarjetas sin cargar el JSON completo.
ALTER TABLE rq_contenidos ADD COLUMN resumen_texto VARCHAR(300) NULL;

CREATE TABLE rq_comentarios (
    id           BIGINT      NOT NULL AUTO_INCREMENT,
    rq_id        BIGINT      NOT NULL,
    usuario_id   BIGINT      NOT NULL,
    texto        TEXT        NOT NULL,
    eliminado_en DATETIME(6) NULL,
    creado_en    DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_coment_rq (rq_id, creado_en),
    CONSTRAINT fk_coment_rq      FOREIGN KEY (rq_id)      REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_coment_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE rq_checklist (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    rq_id          BIGINT       NOT NULL,
    texto          VARCHAR(255) NOT NULL,
    hecho          BOOLEAN      NOT NULL DEFAULT FALSE,
    orden          INT          NOT NULL DEFAULT 0,
    completado_por BIGINT       NULL,
    creado_en      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_check_rq (rq_id, orden),
    CONSTRAINT fk_check_rq      FOREIGN KEY (rq_id)          REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_check_usuario FOREIGN KEY (completado_por) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
