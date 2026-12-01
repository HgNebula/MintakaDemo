-- ---------------------------------------------------------------------------
-- Personalización (estilo Trello): portada de cada RQ y fondo por usuario
-- ---------------------------------------------------------------------------
ALTER TABLE requerimientos
    ADD COLUMN portada_url   VARCHAR(200) NULL COMMENT 'Imagen de portada: /api/imagenes/{uuid}',
    ADD COLUMN portada_color VARCHAR(9)   NULL COMMENT 'Color sólido de portada (#RRGGBB)';

ALTER TABLE usuarios
    ADD COLUMN fondo VARCHAR(300) NULL COMMENT 'Fondo elegido: color:#hex | grad:clave | img:/api/imagenes/uuid';

-- Imágenes sueltas (fondos, portadas, imágenes de notas): no pertenecen a un RQ concreto
ALTER TABLE adjuntos_rq DROP FOREIGN KEY fk_adjunto_rq;
ALTER TABLE adjuntos_rq MODIFY rq_id BIGINT NULL;
ALTER TABLE adjuntos_rq ADD CONSTRAINT fk_adjunto_rq FOREIGN KEY (rq_id) REFERENCES requerimientos (id) ON DELETE CASCADE;

-- ---------------------------------------------------------------------------
-- Páginas de documentación (estilo Notion). Tabla propia, NO dentro del RQ:
-- así sobreviven al borrado del RQ y pueden existir sueltas (privadas o compartidas).
--   RQ         -> nota de un requerimiento (la ve quien ve el RQ)
--   PRIVADA    -> solo su propietario
--   COMPARTIDA -> todos
-- ---------------------------------------------------------------------------
CREATE TABLE paginas (
    id              BIGINT       NOT NULL AUTO_INCREMENT,
    rq_id           BIGINT       NULL,
    ambito          ENUM('RQ','PRIVADA','COMPARTIDA') NOT NULL,
    titulo          VARCHAR(200) NOT NULL,
    icono           VARCHAR(16)  NULL,
    contenido       JSON         NULL,
    resumen_texto   VARCHAR(300) NULL,
    propietario_id  BIGINT       NOT NULL,
    actualizado_por BIGINT       NULL,
    version         BIGINT       NOT NULL DEFAULT 0,
    eliminado_en    DATETIME(6)  NULL,
    creado_en       DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_pag_rq (rq_id, eliminado_en),
    KEY ix_pag_ambito (ambito, propietario_id, eliminado_en),
    KEY ix_pag_actualizado (actualizado_en),
    CONSTRAINT fk_pag_rq          FOREIGN KEY (rq_id)           REFERENCES requerimientos (id),
    CONSTRAINT fk_pag_propietario FOREIGN KEY (propietario_id)  REFERENCES usuarios (id),
    CONSTRAINT fk_pag_actualizado FOREIGN KEY (actualizado_por) REFERENCES usuarios (id),
    CONSTRAINT ck_pag_ambito CHECK ((ambito = 'RQ' AND rq_id IS NOT NULL) OR (ambito <> 'RQ' AND rq_id IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Actividad: bitácora global de eventos (incluye los propios), para la pestaña "Actividad" de la campana
-- ---------------------------------------------------------------------------
CREATE TABLE actividad (
    id        BIGINT       NOT NULL AUTO_INCREMENT,
    rq_id     BIGINT       NULL,
    tipo      VARCHAR(30)  NOT NULL,
    mensaje   VARCHAR(400) NOT NULL,
    actor_id  BIGINT       NULL,
    creado_en DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_actividad_fecha (creado_en),
    CONSTRAINT fk_act_rq    FOREIGN KEY (rq_id)    REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_act_actor FOREIGN KEY (actor_id) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Eliminación de RQs con aprobación: solo ADMIN elimina; el resto solicita.
-- ---------------------------------------------------------------------------
CREATE TABLE solicitudes_eliminacion (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    rq_id            BIGINT       NOT NULL,
    solicitante_id   BIGINT       NOT NULL,
    motivo           VARCHAR(500) NOT NULL,
    estado           ENUM('PENDIENTE','APROBADA','RECHAZADA') NOT NULL DEFAULT 'PENDIENTE',
    resuelto_por     BIGINT       NULL,
    resuelto_en      DATETIME(6)  NULL,
    comentario_admin VARCHAR(500) NULL,
    creado_en        DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_solic_estado (estado, creado_en),
    KEY ix_solic_rq (rq_id),
    CONSTRAINT fk_solic_rq          FOREIGN KEY (rq_id)          REFERENCES requerimientos (id),
    CONSTRAINT fk_solic_solicitante FOREIGN KEY (solicitante_id) REFERENCES usuarios (id),
    CONSTRAINT fk_solic_resuelto    FOREIGN KEY (resuelto_por)   REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
