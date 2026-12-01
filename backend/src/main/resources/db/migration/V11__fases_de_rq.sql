-- Fase 3 del PLAN.md: un RQ grande se divide en FASES (hijos ligeros), cada una con su responsable, fechas y estado.
--   · Ejemplo: «cuenta nueva» → Fase 1 Móvil (App Móvil) para una persona, Fase 2 Web (App Web) para otra.
--   · Código de la fase: <código del RQ>-F<número> (RQEC0000123-F1).
--   · Estados de la fase: PENDIENTE (aún sin responsable) → ASIGNADO → EN_DESARROLLO → FINALIZADO.
--   · Cualquiera que atienda el RQ (o el coordinador) puede proponer fases; solo el coordinador/admin las asigna (responsable + inicio + fin).
-- IDEMPOTENTE (CREATE TABLE IF NOT EXISTS). La API PHP no corre migraciones: se ejecuta a mano en HeidiSQL sobre gestor_rq,
-- ANTES de subir el paquete que la usa.

CREATE TABLE IF NOT EXISTS rq_fases (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    rq_id          BIGINT       NOT NULL,
    numero         INT          NOT NULL,
    titulo         VARCHAR(255) NOT NULL,
    herramienta_id INT          NULL,
    responsable_id BIGINT       NULL,
    fecha_inicio   DATE         NULL,
    fecha_fin      DATE         NULL,
    estado         VARCHAR(20)  NOT NULL DEFAULT 'PENDIENTE',
    creado_por     BIGINT       NOT NULL,
    creado_en      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    terminado_en   DATETIME(6)  NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_fase_numero (rq_id, numero),
    KEY ix_fase_responsable (responsable_id, estado),
    KEY ix_fase_estado (estado),
    CONSTRAINT fk_fase_rq          FOREIGN KEY (rq_id)          REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_fase_herramienta FOREIGN KEY (herramienta_id) REFERENCES herramientas (id)   ON DELETE SET NULL,
    CONSTRAINT fk_fase_responsable FOREIGN KEY (responsable_id) REFERENCES usuarios (id)       ON DELETE SET NULL,
    CONSTRAINT fk_fase_creador     FOREIGN KEY (creado_por)     REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
