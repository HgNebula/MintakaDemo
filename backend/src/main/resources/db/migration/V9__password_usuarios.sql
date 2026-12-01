-- Contraseñas personales (login tradicional: correo + contraseña, como alternativa a Microsoft 365).
-- Solo se guarda el HASH (bcrypt, generado por la aplicación), nunca la contraseña. NULL = sin contraseña personal
-- (entonces solo sirve Microsoft 365 o, si está configurado, el código de acceso compartido).
-- Idempotente: se puede ejecutar más de una vez (MySQL no tiene ADD COLUMN IF NOT EXISTS; se comprueba antes).

SET @existe := (SELECT COUNT(*) FROM information_schema.columns
                WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'password_hash');
SET @sql := IF(@existe = 0,
    'ALTER TABLE usuarios
        ADD COLUMN password_hash VARCHAR(255) NULL COMMENT ''Hash bcrypt de la contraseña personal'',
        ADD COLUMN password_cambiada_en DATETIME(6) NULL',
    'SELECT ''V9 ya aplicada'' AS estado');
PREPARE v9 FROM @sql;
EXECUTE v9;
DEALLOCATE PREPARE v9;
