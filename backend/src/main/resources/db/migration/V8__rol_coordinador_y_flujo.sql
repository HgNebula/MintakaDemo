-- Nuevo rol COORDINADOR (coordinador de desarrollo) y matriz de transiciones acorde al proceso real:
--   · los analistas SUBEN los RQs (y los editan mientras estén Pendientes);
--   · el coordinador los asigna a los desarrolladores y, junto con ellos, los atiende (cambia el estado);
--   · el administrador puede todo.
-- Idempotente: se puede ejecutar más de una vez (útil porque el backend PHP no corre migraciones y esto se aplica a mano).

INSERT IGNORE INTO roles (codigo, nombre) VALUES ('COORDINADOR', 'Coordinador de desarrollo');

-- El analista ya no mueve estados.
DELETE t FROM transiciones_permitidas t
JOIN roles r ON r.id = t.rol_id
WHERE r.codigo = 'ANALISTA';

-- Pendiente → En Calidad, En Calidad → Terminado y En Calidad → Pendiente (rechazo): coordinador y desarrolladores
INSERT IGNORE INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id
FROM estados o JOIN estados d JOIN roles r
WHERE r.codigo IN ('ADMIN', 'COORDINADOR', 'DESARROLLADOR')
  AND ((o.codigo = 'PENDIENTE' AND d.codigo = 'CALIDAD')
    OR (o.codigo = 'CALIDAD' AND d.codigo IN ('TERMINADO', 'PENDIENTE')));

-- Reapertura (Terminado → Pendiente): administrador y coordinador
INSERT IGNORE INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id
FROM estados o JOIN estados d JOIN roles r
WHERE o.codigo = 'TERMINADO' AND d.codigo = 'PENDIENTE' AND r.codigo IN ('ADMIN', 'COORDINADOR');
