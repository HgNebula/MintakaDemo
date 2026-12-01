-- Los puntos del checklist de un RQ se pueden asignar a una persona (un RQ largo con 6 puntos: 2 los hace una, 2 otra, 2 otra).
-- Quien se asigna debe ser uno de los responsables del RQ (lo valida la API). Si la persona se elimina, el punto queda sin asignar.
-- IDEMPOTENTE: se puede ejecutar más de una vez (la API PHP no corre migraciones: se aplica a mano en HeidiSQL sobre gestor_rq).

SET @existe := (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'rq_checklist' AND column_name = 'responsable_id');
SET @sql := IF(@existe = 0,
    'ALTER TABLE rq_checklist
        ADD COLUMN responsable_id BIGINT NULL AFTER completado_por,
        ADD KEY ix_check_responsable (responsable_id),
        ADD CONSTRAINT fk_check_responsable FOREIGN KEY (responsable_id) REFERENCES usuarios (id) ON DELETE SET NULL',
    'SELECT ''V13 ya aplicada'' AS estado');
PREPARE v13 FROM @sql;
EXECUTE v13;
DEALLOCATE PREPARE v13;
