-- Notificaciones persistentes por usuario ("Ana movió RQEC0000012 a Terminado").
-- Se generan para los involucrados en el RQ (responsables y creador), excluyendo a quien hizo el cambio.
CREATE TABLE notificaciones (
    id         BIGINT       NOT NULL AUTO_INCREMENT,
    usuario_id BIGINT       NOT NULL,
    rq_id      BIGINT       NULL,
    tipo       VARCHAR(30)  NOT NULL,
    mensaje    VARCHAR(400) NOT NULL,
    actor_id   BIGINT       NULL,
    leida      BOOLEAN      NOT NULL DEFAULT FALSE,
    creado_en  DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_notif_usuario (usuario_id, leida, creado_en),
    CONSTRAINT fk_notif_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
    CONSTRAINT fk_notif_rq      FOREIGN KEY (rq_id)      REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_notif_actor   FOREIGN KEY (actor_id)   REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
