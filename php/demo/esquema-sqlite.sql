-- ============================================================================
-- MintakaRQ — esquema para SQLite (solo para la DEMO EN VIVO: la API PHP corriendo en el navegador con php-wasm).
--
-- Es el estado final de las migraciones de MySQL (backend/src/main/resources/db/migration, V1 a V13) más las tablas que
-- la API crea al vuelo (presencia, usuario_fotos, rq_solicitud, soporte_evidencias, soporte_avisos), escrito en SQLite:
--   · DATETIME(6) se guarda como texto 'AAAA-MM-DD HH:MM:SS.ffffff' (UTC), BOOLEAN como 0/1 y JSON como texto.
--   · ON UPDATE CURRENT_TIMESTAMP(6) de MySQL se reproduce con un trigger por tabla (al final).
--   · COLLATE NOCASE donde MySQL compara sin distinguir mayúsculas (correos, nombres de catálogo, códigos).
-- Si se agrega una migración a MySQL, hay que reflejarla aquí.
-- ============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE roles (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nombre         TEXT NOT NULL,
    creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE usuarios (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    correo               TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nombre               TEXT NOT NULL,
    activo               INTEGER NOT NULL DEFAULT 1,
    azure_oid            TEXT NULL UNIQUE,
    ultimo_acceso        TEXT NULL,
    fondo                TEXT NULL,
    password_hash        TEXT NULL,
    password_cambiada_en TEXT NULL,
    creado_en            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE usuario_roles (
    usuario_id INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    rol_id     INTEGER NOT NULL REFERENCES roles (id),
    PRIMARY KEY (usuario_id, rol_id)
);

CREATE TABLE clientes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    activo         INTEGER NOT NULL DEFAULT 1,
    creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE herramientas (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    activo         INTEGER NOT NULL DEFAULT 1,
    creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE estados (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    nombre         TEXT NOT NULL,
    orden          INTEGER NOT NULL,
    color          TEXT NOT NULL DEFAULT '#9A9DA3',
    es_inicial     INTEGER NOT NULL DEFAULT 0,
    es_final       INTEGER NOT NULL DEFAULT 0,
    creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE transiciones_permitidas (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    estado_origen_id  INTEGER NOT NULL REFERENCES estados (id),
    estado_destino_id INTEGER NOT NULL REFERENCES estados (id),
    rol_id            INTEGER NOT NULL REFERENCES roles (id),
    UNIQUE (estado_origen_id, estado_destino_id, rol_id),
    CHECK (estado_origen_id <> estado_destino_id)
);

CREATE TABLE contadores (
    nombre TEXT NOT NULL PRIMARY KEY,
    valor  INTEGER NOT NULL
);

CREATE TABLE requerimientos (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    codigo           TEXT NOT NULL UNIQUE COLLATE NOCASE,
    titulo           TEXT NOT NULL,
    cliente_id       INTEGER NULL REFERENCES clientes (id),
    fecha_inicio     TEXT NULL,
    fecha_fin        TEXT NULL,
    estado_actual_id INTEGER NOT NULL REFERENCES estados (id),
    creado_por       INTEGER NOT NULL REFERENCES usuarios (id),
    version          INTEGER NOT NULL DEFAULT 0,
    eliminado_en     TEXT NULL,
    portada_url      TEXT NULL,
    portada_color    TEXT NULL,
    terminado_en     TEXT NULL,
    creado_en        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    CHECK (fecha_fin IS NULL OR fecha_inicio IS NULL OR fecha_fin >= fecha_inicio)
);
CREATE INDEX ix_rq_estado ON requerimientos (estado_actual_id, eliminado_en);
CREATE INDEX ix_rq_cliente ON requerimientos (cliente_id);
CREATE INDEX ix_rq_fecha_inicio ON requerimientos (fecha_inicio);
CREATE INDEX ix_rq_actualizado ON requerimientos (actualizado_en);

CREATE TABLE rq_contenidos (
    rq_id           INTEGER NOT NULL PRIMARY KEY REFERENCES requerimientos (id) ON DELETE CASCADE,
    contenido       TEXT NULL,
    version         INTEGER NOT NULL DEFAULT 0,
    actualizado_por INTEGER NULL REFERENCES usuarios (id),
    resumen_texto   TEXT NULL,
    creado_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE rq_responsables (
    rq_id      INTEGER NOT NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    usuario_id INTEGER NOT NULL REFERENCES usuarios (id),
    rol_en_rq  TEXT NOT NULL DEFAULT 'RESPONSABLE',
    creado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    PRIMARY KEY (rq_id, usuario_id)
);
CREATE INDEX ix_resp_usuario ON rq_responsables (usuario_id);

CREATE TABLE rq_herramientas (
    rq_id          INTEGER NOT NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    herramienta_id INTEGER NOT NULL REFERENCES herramientas (id),
    PRIMARY KEY (rq_id, herramienta_id)
);

CREATE TABLE rq_historial_estados (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id              INTEGER NOT NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    estado_anterior_id INTEGER NULL REFERENCES estados (id),
    estado_nuevo_id    INTEGER NOT NULL REFERENCES estados (id),
    usuario_id         INTEGER NOT NULL REFERENCES usuarios (id),
    comentario         TEXT NULL,
    creado_en          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_hist_estado_rq ON rq_historial_estados (rq_id, creado_en);

CREATE TABLE rq_historial_cambios (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id          INTEGER NOT NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    campo          TEXT NOT NULL,
    valor_anterior TEXT NULL,
    valor_nuevo    TEXT NULL,
    usuario_id     INTEGER NOT NULL REFERENCES usuarios (id),
    creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_hist_cambio_rq ON rq_historial_cambios (rq_id, creado_en);

CREATE TABLE adjuntos_rq (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id                INTEGER NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    nombre_archivo       TEXT NOT NULL,
    clave_almacenamiento TEXT NOT NULL UNIQUE,
    tipo_mime            TEXT NOT NULL,
    tamano_bytes         INTEGER NOT NULL,
    tipo                 TEXT NOT NULL DEFAULT 'ADJUNTO' CHECK (tipo IN ('ADJUNTO', 'IMAGEN_EDITOR')),
    subido_por           INTEGER NOT NULL REFERENCES usuarios (id),
    eliminado_en         TEXT NULL,
    creado_en            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_adjunto_rq ON adjuntos_rq (rq_id, eliminado_en);

CREATE TABLE rq_comentarios (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id        INTEGER NOT NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    usuario_id   INTEGER NOT NULL REFERENCES usuarios (id),
    texto        TEXT NOT NULL,
    eliminado_en TEXT NULL,
    creado_en    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_coment_rq ON rq_comentarios (rq_id, creado_en);

CREATE TABLE rq_checklist (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id          INTEGER NOT NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    texto          TEXT NOT NULL,
    hecho          INTEGER NOT NULL DEFAULT 0,
    orden          INTEGER NOT NULL DEFAULT 0,
    completado_por INTEGER NULL REFERENCES usuarios (id),
    responsable_id INTEGER NULL REFERENCES usuarios (id) ON DELETE SET NULL,
    creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_check_rq ON rq_checklist (rq_id, orden);
CREATE INDEX ix_check_responsable ON rq_checklist (responsable_id);

CREATE TABLE notificaciones (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    rq_id      INTEGER NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    tipo       TEXT NOT NULL,
    mensaje    TEXT NOT NULL,
    actor_id   INTEGER NULL REFERENCES usuarios (id) ON DELETE SET NULL,
    leida      INTEGER NOT NULL DEFAULT 0,
    creado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_notif_usuario ON notificaciones (usuario_id, leida, creado_en);

CREATE TABLE paginas (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id           INTEGER NULL REFERENCES requerimientos (id),
    ambito          TEXT NOT NULL CHECK (ambito IN ('RQ', 'PRIVADA', 'COMPARTIDA')),
    titulo          TEXT NOT NULL,
    icono           TEXT NULL,
    contenido       TEXT NULL,
    resumen_texto   TEXT NULL,
    propietario_id  INTEGER NOT NULL REFERENCES usuarios (id),
    actualizado_por INTEGER NULL REFERENCES usuarios (id),
    version         INTEGER NOT NULL DEFAULT 0,
    eliminado_en    TEXT NULL,
    creado_en       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    CHECK ((ambito = 'RQ' AND rq_id IS NOT NULL) OR (ambito <> 'RQ' AND rq_id IS NULL))
);
CREATE INDEX ix_pag_rq ON paginas (rq_id, eliminado_en);
CREATE INDEX ix_pag_ambito ON paginas (ambito, propietario_id, eliminado_en);

CREATE TABLE actividad (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id     INTEGER NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    tipo      TEXT NOT NULL,
    mensaje   TEXT NOT NULL,
    actor_id  INTEGER NULL REFERENCES usuarios (id) ON DELETE SET NULL,
    creado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_actividad_fecha ON actividad (creado_en);

CREATE TABLE solicitudes_eliminacion (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id            INTEGER NOT NULL REFERENCES requerimientos (id),
    solicitante_id   INTEGER NOT NULL REFERENCES usuarios (id),
    motivo           TEXT NOT NULL,
    estado           TEXT NOT NULL DEFAULT 'PENDIENTE' CHECK (estado IN ('PENDIENTE', 'APROBADA', 'RECHAZADA')),
    resuelto_por     INTEGER NULL REFERENCES usuarios (id),
    resuelto_en      TEXT NULL,
    comentario_admin TEXT NULL,
    creado_en        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_solic_estado ON solicitudes_eliminacion (estado, creado_en);
CREATE INDEX ix_solic_rq ON solicitudes_eliminacion (rq_id);

CREATE TABLE rq_fases (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    rq_id          INTEGER NOT NULL REFERENCES requerimientos (id) ON DELETE CASCADE,
    numero         INTEGER NOT NULL,
    titulo         TEXT NOT NULL,
    herramienta_id INTEGER NULL REFERENCES herramientas (id) ON DELETE SET NULL,
    responsable_id INTEGER NULL REFERENCES usuarios (id) ON DELETE SET NULL,
    fecha_inicio   TEXT NULL,
    fecha_fin      TEXT NULL,
    estado         TEXT NOT NULL DEFAULT 'PENDIENTE',
    creado_por     INTEGER NOT NULL REFERENCES usuarios (id),
    creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    terminado_en   TEXT NULL,
    UNIQUE (rq_id, numero)
);
CREATE INDEX ix_fase_responsable ON rq_fases (responsable_id, estado);
CREATE INDEX ix_fase_estado ON rq_fases (estado);

CREATE TABLE soportes (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id     INTEGER NOT NULL REFERENCES usuarios (id),
    titulo         TEXT NOT NULL,
    cliente_id     INTEGER NULL REFERENCES clientes (id) ON DELETE SET NULL,
    herramienta_id INTEGER NULL REFERENCES herramientas (id) ON DELETE SET NULL,
    nota           TEXT NULL,
    inicio         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    cierre         TEXT NULL,
    minutos        INTEGER NULL,
    creado_en      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);
CREATE INDEX ix_soporte_usuario ON soportes (usuario_id, inicio);
CREATE INDEX ix_soporte_inicio ON soportes (inicio);

-- Tablas que la API PHP crea al vuelo con CREATE TABLE IF NOT EXISTS
CREATE TABLE usuario_fotos (
    usuario_id     INTEGER NOT NULL PRIMARY KEY REFERENCES usuarios (id) ON DELETE CASCADE,
    url            TEXT NOT NULL,
    actualizado_en TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE presencia (
    usuario_id  INTEGER NOT NULL PRIMARY KEY,
    nombre      TEXT NOT NULL,
    vista       TEXT NOT NULL,
    x           REAL NULL,
    y           REAL NULL,
    arrastrando TEXT NULL,
    actualizado TEXT NOT NULL
);
CREATE INDEX ix_presencia_actualizado ON presencia (actualizado);

CREATE TABLE rq_solicitud (
    rq_id              INTEGER NOT NULL PRIMARY KEY REFERENCES requerimientos (id) ON DELETE CASCADE,
    direccion          TEXT NULL,
    solicitante_correo TEXT NULL
);

CREATE TABLE soporte_evidencias (
    soporte_id INTEGER NOT NULL PRIMARY KEY REFERENCES soportes (id) ON DELETE CASCADE,
    url        TEXT NOT NULL,
    subido_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now'))
);

CREATE TABLE soporte_avisos (
    soporte_id INTEGER NOT NULL REFERENCES soportes (id) ON DELETE CASCADE,
    nivel      TEXT NOT NULL,
    creado_en  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%f', 'now')),
    PRIMARY KEY (soporte_id, nivel)
);

-- ON UPDATE CURRENT_TIMESTAMP(6): si la sentencia no fijó actualizado_en, se pone la hora actual.
CREATE TRIGGER tr_roles_act AFTER UPDATE ON roles FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE roles SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_usuarios_act AFTER UPDATE ON usuarios FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE usuarios SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_clientes_act AFTER UPDATE ON clientes FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE clientes SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_herramientas_act AFTER UPDATE ON herramientas FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE herramientas SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_estados_act AFTER UPDATE ON estados FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE estados SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_requerimientos_act AFTER UPDATE ON requerimientos FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE requerimientos SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_rq_contenidos_act AFTER UPDATE ON rq_contenidos FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE rq_contenidos SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_rq_checklist_act AFTER UPDATE ON rq_checklist FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE rq_checklist SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_paginas_act AFTER UPDATE ON paginas FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE paginas SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;
CREATE TRIGGER tr_rq_fases_act AFTER UPDATE ON rq_fases FOR EACH ROW WHEN NEW.actualizado_en IS OLD.actualizado_en
BEGIN UPDATE rq_fases SET actualizado_en = strftime('%Y-%m-%d %H:%M:%f', 'now') WHERE rowid = NEW.rowid; END;

-- ============================================================================
-- Datos base (resultado final de V2, V3, V4, V8 y V10)
-- ============================================================================
INSERT INTO roles (id, codigo, nombre) VALUES
    (1, 'ADMIN', 'Administrador'),
    (2, 'ANALISTA', 'Analista'),
    (3, 'DESARROLLADOR', 'Desarrollador'),
    (4, 'QA', 'QA'),
    (5, 'COORDINADOR', 'Coordinador de desarrollo'),
    (6, 'COMERCIAL', 'Comercial');

INSERT INTO estados (id, codigo, nombre, orden, color, es_inicial, es_final) VALUES
    (1, 'PENDIENTE',     'Pendiente',     1, '#D97706', 1, 0),
    (2, 'CALIDAD',       'En Calidad',    4, '#2563EB', 0, 0),
    (3, 'TERMINADO',     'Terminado',     5, '#16A34A', 0, 1),
    (4, 'ASIGNADO',      'Asignado',      2, '#8B5CF6', 0, 0),
    (5, 'EN_DESARROLLO', 'En desarrollo', 3, '#0D9488', 0, 0);

-- Matriz de V10: asignar/devolver (admin, coordinador); trabajar (+ desarrollador); confirmar, rechazar y reabrir (admin, coordinador)
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o, estados d, roles r
WHERE r.codigo IN ('ADMIN', 'COORDINADOR')
  AND ((o.codigo = 'PENDIENTE' AND d.codigo = 'ASIGNADO') OR (o.codigo = 'ASIGNADO' AND d.codigo = 'PENDIENTE'));
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o, estados d, roles r
WHERE r.codigo IN ('ADMIN', 'COORDINADOR', 'DESARROLLADOR')
  AND ((o.codigo = 'ASIGNADO' AND d.codigo = 'EN_DESARROLLO')
    OR (o.codigo = 'EN_DESARROLLO' AND d.codigo = 'ASIGNADO')
    OR (o.codigo = 'EN_DESARROLLO' AND d.codigo = 'CALIDAD'));
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o, estados d, roles r
WHERE r.codigo IN ('ADMIN', 'COORDINADOR')
  AND ((o.codigo = 'CALIDAD' AND d.codigo = 'TERMINADO')
    OR (o.codigo = 'CALIDAD' AND d.codigo = 'EN_DESARROLLO')
    OR (o.codigo = 'TERMINADO' AND d.codigo = 'EN_DESARROLLO'));

INSERT INTO herramientas (nombre) VALUES ('App Web'), ('App Móvil');

INSERT INTO contadores (nombre, valor) VALUES ('RQ', 0);
