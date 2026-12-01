-- Datos base: roles, estados, matriz de transiciones y catálogos iniciales.
-- La matriz de transiciones es una PROPUESTA por defecto: se ajusta con el
-- equipo editando la tabla transiciones_permitidas (no requiere tocar código).

INSERT INTO roles (codigo, nombre) VALUES
    ('ADMIN',         'Administrador'),
    ('ANALISTA',      'Analista'),
    ('DESARROLLADOR', 'Desarrollador'),
    ('QA',            'QA');

INSERT INTO estados (codigo, nombre, orden, color, es_inicial, es_final) VALUES
    ('PENDIENTE', 'Pendiente', 1, '#F5A524', TRUE,  FALSE),
    ('CALIDAD',   'Calidad',   2, '#5E6BFF', FALSE, FALSE),
    ('TERMINADO', 'Terminado', 3, '#17C964', FALSE, TRUE);

-- Pendiente -> Calidad : quien desarrolla/analiza envía a revisión
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o, estados d, roles r
WHERE o.codigo = 'PENDIENTE' AND d.codigo = 'CALIDAD' AND r.codigo IN ('ADMIN', 'ANALISTA', 'DESARROLLADOR');

-- Calidad -> Terminado y Calidad -> Pendiente (rechazo): decide QA
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o, estados d, roles r
WHERE o.codigo = 'CALIDAD' AND d.codigo IN ('TERMINADO', 'PENDIENTE') AND r.codigo IN ('ADMIN', 'QA');

-- Terminado -> Pendiente (reapertura): solo administrador
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o, estados d, roles r
WHERE o.codigo = 'TERMINADO' AND d.codigo = 'PENDIENTE' AND r.codigo = 'ADMIN';

INSERT INTO herramientas (nombre) VALUES ('App Web'), ('App Móvil');

-- Último correlativo usado (el siguiente RQ será 1). Al migrar desde Smartsheet,
-- subir este valor al último código existente (ej. 160 para RQEC0000160).
INSERT INTO contadores (nombre, valor) VALUES ('RQ', 0);
