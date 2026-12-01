-- Fase 4 del PLAN.md: SOPORTES. Son interrupciones no planificadas (un analista pide ayuda con una app) que registra la propia
-- persona que las atiende (desarrollador, coordinador o administrador); nadie se los asigna. Alimentan los indicadores
-- (cuánto tiempo se fue en soporte y por qué un RQ se retrasó). No hay cronómetro manual: el soporte nace «en curso» con la hora de
-- inicio, se cierra con un botón y los minutos se calculan solos (editables); también se puede registrar uno ya terminado.
-- IDEMPOTENTE. Se ejecuta a mano en HeidiSQL sobre gestor_rq ANTES de subir el paquete que lo usa.

CREATE TABLE IF NOT EXISTS soportes (
    id             BIGINT        NOT NULL AUTO_INCREMENT,
    usuario_id     BIGINT        NOT NULL,
    titulo         VARCHAR(255)  NOT NULL,
    cliente_id     INT           NULL,
    herramienta_id INT           NULL,
    nota           VARCHAR(1000) NULL,
    inicio         DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    cierre         DATETIME(6)   NULL,
    minutos        INT           NULL,
    creado_en      DATETIME(6)   NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_soporte_usuario (usuario_id, inicio),
    KEY ix_soporte_inicio (inicio),
    CONSTRAINT fk_soporte_usuario     FOREIGN KEY (usuario_id)     REFERENCES usuarios (id),
    CONSTRAINT fk_soporte_cliente     FOREIGN KEY (cliente_id)     REFERENCES clientes (id)     ON DELETE SET NULL,
    CONSTRAINT fk_soporte_herramienta FOREIGN KEY (herramienta_id) REFERENCES herramientas (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
