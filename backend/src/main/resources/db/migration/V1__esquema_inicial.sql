-- ============================================================================
-- Gestor de RQs — esquema inicial (MySQL 8, InnoDB, utf8mb4)
-- Convención: tablas en español y plural; auditoría con creado_en/actualizado_en.
-- ============================================================================

CREATE TABLE roles (
    id             INT          NOT NULL AUTO_INCREMENT,
    codigo         VARCHAR(30)  NOT NULL,
    nombre         VARCHAR(60)  NOT NULL,
    creado_en      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_roles_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE usuarios (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    correo         VARCHAR(190) NOT NULL,
    nombre         VARCHAR(120) NOT NULL,
    activo         BOOLEAN      NOT NULL DEFAULT TRUE,
    azure_oid      VARCHAR(64)  NULL COMMENT 'Object ID del usuario en Microsoft Entra ID',
    ultimo_acceso  DATETIME(6)  NULL,
    creado_en      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_usuarios_correo (correo),
    UNIQUE KEY uk_usuarios_azure_oid (azure_oid)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE usuario_roles (
    usuario_id BIGINT NOT NULL,
    rol_id     INT    NOT NULL,
    PRIMARY KEY (usuario_id, rol_id),
    CONSTRAINT fk_usuario_roles_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
    CONSTRAINT fk_usuario_roles_rol     FOREIGN KEY (rol_id)     REFERENCES roles (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE clientes (
    id             INT          NOT NULL AUTO_INCREMENT,
    nombre         VARCHAR(120) NOT NULL,
    activo         BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_en      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_clientes_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE herramientas (
    id             INT          NOT NULL AUTO_INCREMENT,
    nombre         VARCHAR(120) NOT NULL,
    activo         BOOLEAN      NOT NULL DEFAULT TRUE,
    creado_en      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_herramientas_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Máquina de estados como datos
-- ---------------------------------------------------------------------------
CREATE TABLE estados (
    id             INT          NOT NULL AUTO_INCREMENT,
    codigo         VARCHAR(30)  NOT NULL,
    nombre         VARCHAR(60)  NOT NULL,
    orden          INT          NOT NULL,
    color          VARCHAR(9)   NOT NULL DEFAULT '#9A9DA3',
    es_inicial     BOOLEAN      NOT NULL DEFAULT FALSE,
    es_final       BOOLEAN      NOT NULL DEFAULT FALSE,
    creado_en      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_estados_codigo (codigo)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Una fila por (origen, destino, rol que puede ejecutar el cambio).
CREATE TABLE transiciones_permitidas (
    id                INT NOT NULL AUTO_INCREMENT,
    estado_origen_id  INT NOT NULL,
    estado_destino_id INT NOT NULL,
    rol_id            INT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uk_transicion (estado_origen_id, estado_destino_id, rol_id),
    CONSTRAINT fk_trans_origen  FOREIGN KEY (estado_origen_id)  REFERENCES estados (id),
    CONSTRAINT fk_trans_destino FOREIGN KEY (estado_destino_id) REFERENCES estados (id),
    CONSTRAINT fk_trans_rol     FOREIGN KEY (rol_id)            REFERENCES roles (id),
    CONSTRAINT ck_trans_distinto CHECK (estado_origen_id <> estado_destino_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Contador para el código correlativo (RQEC0000160). Se bloquea la fila al generar.
CREATE TABLE contadores (
    nombre VARCHAR(40) NOT NULL,
    valor  BIGINT      NOT NULL,
    PRIMARY KEY (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Requerimientos
-- ---------------------------------------------------------------------------
CREATE TABLE requerimientos (
    id               BIGINT       NOT NULL AUTO_INCREMENT,
    codigo           VARCHAR(20)  NOT NULL,
    titulo           VARCHAR(255) NOT NULL,
    cliente_id       INT          NULL,
    herramienta_id   INT          NULL,
    fecha_inicio     DATE         NULL,
    fecha_fin        DATE         NULL,
    estado_actual_id INT          NOT NULL,
    creado_por       BIGINT       NOT NULL,
    version          BIGINT       NOT NULL DEFAULT 0 COMMENT 'Bloqueo optimista',
    eliminado_en     DATETIME(6)  NULL COMMENT 'Borrado lógico',
    creado_en        DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en   DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_rq_codigo (codigo),
    KEY ix_rq_estado (estado_actual_id, eliminado_en),
    KEY ix_rq_cliente (cliente_id),
    KEY ix_rq_herramienta (herramienta_id),
    KEY ix_rq_fecha_inicio (fecha_inicio),
    KEY ix_rq_actualizado (actualizado_en),
    CONSTRAINT fk_rq_cliente     FOREIGN KEY (cliente_id)       REFERENCES clientes (id),
    CONSTRAINT fk_rq_herramienta FOREIGN KEY (herramienta_id)   REFERENCES herramientas (id),
    CONSTRAINT fk_rq_estado      FOREIGN KEY (estado_actual_id) REFERENCES estados (id),
    CONSTRAINT fk_rq_creado_por  FOREIGN KEY (creado_por)       REFERENCES usuarios (id),
    CONSTRAINT ck_rq_fechas CHECK (fecha_fin IS NULL OR fecha_inicio IS NULL OR fecha_fin >= fecha_inicio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Contenido enriquecido (documento JSON de Tiptap). Tabla aparte para que el
-- listado de la grilla no cargue documentos pesados y para versionar ediciones.
CREATE TABLE rq_contenidos (
    rq_id          BIGINT      NOT NULL,
    contenido      JSON        NULL,
    version        BIGINT      NOT NULL DEFAULT 0,
    actualizado_por BIGINT     NULL,
    creado_en      DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    actualizado_en DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
    PRIMARY KEY (rq_id),
    CONSTRAINT fk_contenido_rq      FOREIGN KEY (rq_id)           REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_contenido_usuario FOREIGN KEY (actualizado_por) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE rq_responsables (
    rq_id      BIGINT      NOT NULL,
    usuario_id BIGINT      NOT NULL,
    rol_en_rq  VARCHAR(30) NOT NULL DEFAULT 'RESPONSABLE',
    creado_en  DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (rq_id, usuario_id),
    KEY ix_resp_usuario (usuario_id),
    CONSTRAINT fk_resp_rq      FOREIGN KEY (rq_id)      REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_resp_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Trazabilidad (solo se inserta, nunca se actualiza)
-- ---------------------------------------------------------------------------
CREATE TABLE rq_historial_estados (
    id                 BIGINT       NOT NULL AUTO_INCREMENT,
    rq_id              BIGINT       NOT NULL,
    estado_anterior_id INT          NULL,
    estado_nuevo_id    INT          NOT NULL,
    usuario_id         BIGINT       NOT NULL,
    comentario         VARCHAR(500) NULL,
    creado_en          DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_hist_estado_rq (rq_id, creado_en),
    CONSTRAINT fk_hist_estado_rq       FOREIGN KEY (rq_id)              REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_hist_estado_anterior FOREIGN KEY (estado_anterior_id) REFERENCES estados (id),
    CONSTRAINT fk_hist_estado_nuevo    FOREIGN KEY (estado_nuevo_id)    REFERENCES estados (id),
    CONSTRAINT fk_hist_estado_usuario  FOREIGN KEY (usuario_id)         REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Cambios de campos (título, cliente, fechas, responsables…): "quién cambió qué y cuándo".
CREATE TABLE rq_historial_cambios (
    id             BIGINT       NOT NULL AUTO_INCREMENT,
    rq_id          BIGINT       NOT NULL,
    campo          VARCHAR(40)  NOT NULL,
    valor_anterior VARCHAR(500) NULL,
    valor_nuevo    VARCHAR(500) NULL,
    usuario_id     BIGINT       NOT NULL,
    creado_en      DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    KEY ix_hist_cambio_rq (rq_id, creado_en),
    CONSTRAINT fk_hist_cambio_rq      FOREIGN KEY (rq_id)      REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_hist_cambio_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------------
-- Adjuntos. El binario vive en el almacenamiento (disco local / Azure Blob);
-- aquí solo metadatos + la clave opaca para recuperarlo.
-- ---------------------------------------------------------------------------
CREATE TABLE adjuntos_rq (
    id                   BIGINT       NOT NULL AUTO_INCREMENT,
    rq_id                BIGINT       NOT NULL,
    nombre_archivo       VARCHAR(255) NOT NULL,
    clave_almacenamiento VARCHAR(120) NOT NULL,
    tipo_mime            VARCHAR(150) NOT NULL,
    tamano_bytes         BIGINT       NOT NULL,
    tipo                 ENUM('ADJUNTO','IMAGEN_EDITOR') NOT NULL DEFAULT 'ADJUNTO',
    subido_por           BIGINT       NOT NULL,
    eliminado_en         DATETIME(6)  NULL,
    creado_en            DATETIME(6)  NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (id),
    UNIQUE KEY uk_adjunto_clave (clave_almacenamiento),
    KEY ix_adjunto_rq (rq_id, eliminado_en),
    CONSTRAINT fk_adjunto_rq      FOREIGN KEY (rq_id)      REFERENCES requerimientos (id) ON DELETE CASCADE,
    CONSTRAINT fk_adjunto_usuario FOREIGN KEY (subido_por) REFERENCES usuarios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
