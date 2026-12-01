-- SOLO PERFIL dev: usuarios de prueba para el login local (sin Microsoft).
INSERT INTO usuarios (correo, nombre) VALUES
    ('admin@dev.local',    'Admin Dev'),
    ('analista@dev.local', 'Ana Analista'),
    ('dev@dev.local',      'Diego Desarrollador'),
    ('qa@dev.local',       'Quino QA');

INSERT INTO usuario_roles (usuario_id, rol_id)
SELECT u.id, r.id FROM usuarios u JOIN roles r ON
    (u.correo = 'admin@dev.local'    AND r.codigo = 'ADMIN') OR
    (u.correo = 'analista@dev.local' AND r.codigo = 'ANALISTA') OR
    (u.correo = 'dev@dev.local'      AND r.codigo = 'DESARROLLADOR') OR
    (u.correo = 'qa@dev.local'       AND r.codigo = 'QA');

INSERT INTO clientes (nombre) VALUES ('Cliente Demo A'), ('Cliente Demo B');
