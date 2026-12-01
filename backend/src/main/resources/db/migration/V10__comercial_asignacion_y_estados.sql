-- Fase 1 del PLAN.md: rol COMERCIAL, flujo de 5 estados y fecha real de cierre.
--   · COMERCIAL: manda hacer los RQs (permisos del analista, no asigna).
--   · Flujo: Pendiente → Asignado → En desarrollo → En Calidad → Terminado.
--       - Asignado: el coordinador asignó responsable(s) y fijó inicio y fin.
--       - En desarrollo: el desarrollador empezó.
--       - En Calidad: desarrolladores y coordinador entregan.
--       - Terminado: lo CONFIRMA el coordinador (o el administrador).
--   · terminado_en: momento real en que se confirmó (la fecha_fin es el plazo que fijó el coordinador y ya no se toca sola).
-- IDEMPOTENTE: se puede ejecutar más de una vez (la API PHP no corre migraciones: se aplica a mano en HeidiSQL sobre gestor_rq).
-- EJECUTAR ANTES de subir el paquete nuevo.

INSERT IGNORE INTO roles (codigo, nombre) VALUES ('COMERCIAL', 'Comercial');

-- ---------------------------------------------------------------- estados
INSERT IGNORE INTO estados (codigo, nombre, orden, color, es_inicial, es_final) VALUES
    ('ASIGNADO',      'Asignado',      2, '#8B5CF6', 0, 0),
    ('EN_DESARROLLO', 'En desarrollo', 3, '#0D9488', 0, 0);

UPDATE estados SET nombre = 'Pendiente',     orden = 1, color = '#D97706', es_inicial = 1, es_final = 0 WHERE codigo = 'PENDIENTE';
UPDATE estados SET nombre = 'Asignado',      orden = 2, color = '#8B5CF6', es_inicial = 0, es_final = 0 WHERE codigo = 'ASIGNADO';
UPDATE estados SET nombre = 'En desarrollo', orden = 3, color = '#0D9488', es_inicial = 0, es_final = 0 WHERE codigo = 'EN_DESARROLLO';
UPDATE estados SET nombre = 'En Calidad',    orden = 4, color = '#2563EB', es_inicial = 0, es_final = 0 WHERE codigo = 'CALIDAD';
UPDATE estados SET nombre = 'Terminado',     orden = 5, color = '#16A34A', es_inicial = 0, es_final = 1 WHERE codigo = 'TERMINADO';

-- ---------------------------------------------------------------- matriz de transiciones (se rehace entera)
DELETE FROM transiciones_permitidas;

-- Asignar y devolver a Pendiente: coordinador y administrador
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o JOIN estados d JOIN roles r
WHERE r.codigo IN ('ADMIN', 'COORDINADOR')
  AND ((o.codigo = 'PENDIENTE' AND d.codigo = 'ASIGNADO') OR (o.codigo = 'ASIGNADO' AND d.codigo = 'PENDIENTE'));

-- Trabajar el RQ: desarrolladores (los asignados), coordinador y administrador
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o JOIN estados d JOIN roles r
WHERE r.codigo IN ('ADMIN', 'COORDINADOR', 'DESARROLLADOR')
  AND ((o.codigo = 'ASIGNADO'      AND d.codigo = 'EN_DESARROLLO')
    OR (o.codigo = 'EN_DESARROLLO' AND d.codigo = 'ASIGNADO')
    OR (o.codigo = 'EN_DESARROLLO' AND d.codigo = 'CALIDAD'));

-- Confirmar, rechazar y reabrir: SOLO coordinador y administrador
INSERT INTO transiciones_permitidas (estado_origen_id, estado_destino_id, rol_id)
SELECT o.id, d.id, r.id FROM estados o JOIN estados d JOIN roles r
WHERE r.codigo IN ('ADMIN', 'COORDINADOR')
  AND ((o.codigo = 'CALIDAD'   AND d.codigo = 'TERMINADO')
    OR (o.codigo = 'CALIDAD'   AND d.codigo = 'EN_DESARROLLO')
    OR (o.codigo = 'TERMINADO' AND d.codigo = 'EN_DESARROLLO'));

-- ---------------------------------------------------------------- fecha real de cierre
SET @existe := (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'requerimientos' AND column_name = 'terminado_en');
SET @sentencia := IF(@existe = 0,
    'ALTER TABLE requerimientos ADD COLUMN terminado_en DATETIME(6) NULL COMMENT ''Momento en que se confirmó como Terminado''',
    'SELECT 1');
PREPARE s FROM @sentencia;
EXECUTE s;
DEALLOCATE PREPARE s;

-- RQs que ya estaban Terminados: se toma su última actualización como aproximación
UPDATE requerimientos r JOIN estados t ON t.codigo = 'TERMINADO'
SET r.terminado_en = r.actualizado_en
WHERE r.estado_actual_id = t.id AND r.terminado_en IS NULL;

-- ---------------------------------------------------------------- datos existentes
-- Un RQ Pendiente que ya tenía responsables estaba, en la práctica, asignado.
UPDATE requerimientos r
JOIN estados p ON p.codigo = 'PENDIENTE'
JOIN estados a ON a.codigo = 'ASIGNADO'
SET r.estado_actual_id = a.id, r.version = r.version + 1
WHERE r.estado_actual_id = p.id AND r.eliminado_en IS NULL
  AND EXISTS (SELECT 1 FROM rq_responsables x WHERE x.rq_id = r.id);
