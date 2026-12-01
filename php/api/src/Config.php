<?php

/**
 * Configuración: primero api/config.local.php (un array; NO va al repositorio), después variables de entorno.
 * Los nombres son los mismos que usaba el backend Java (DB_USER, JWT_SECRET, ADMIN_EMAILS…).
 */
class Config
{
    private static $archivo = null;

    public static function get($clave, $defecto = null)
    {
        if (self::$archivo === null) {
            $ruta = __DIR__ . '/../config.local.php';
            self::$archivo = is_file($ruta) ? (array) require $ruta : [];
        }
        if (array_key_exists($clave, self::$archivo) && self::$archivo[$clave] !== '') {
            return self::$archivo[$clave];
        }
        $env = getenv($clave);
        return ($env !== false && $env !== '') ? $env : $defecto;
    }

    public static function bool($clave, $defecto = false)
    {
        $v = self::get($clave);
        if ($v === null) return $defecto;
        return in_array(strtolower((string) $v), ['1', 'true', 'si', 'sí', 'yes', 'on'], true);
    }

    public static function lista($clave)
    {
        $v = self::get($clave, '');
        return array_values(array_filter(array_map('trim', explode(',', (string) $v)), function ($x) { return $x !== ''; }));
    }
}
