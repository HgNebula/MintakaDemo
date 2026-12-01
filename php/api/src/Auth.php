<?php

/** Usuario autenticado de la petición actual y comprobación de roles. */
class Auth
{
    private static $actual = false;

    /** @return array|null {id, correo, nombre, roles[]} */
    public static function actual()
    {
        if (self::$actual === false) {
            self::$actual = null;
            $h = Http::cabecera('Authorization');
            if ($h !== null && stripos($h, 'Bearer ') === 0) {
                $u = Jwt::validar(trim(substr($h, 7)));
                if ($u !== null) {
                    // El token solo identifica a la persona: sus roles y si sigue activa se leen de la base en cada petición,
                    // así un cambio de rol o una desactivación se notan al instante (no al caducar la sesión).
                    $f = Db::una('SELECT activo, nombre, correo FROM usuarios WHERE id = ?', [$u['id']]);
                    if ($f && Util::bool($f['activo'])) {
                        $u['nombre'] = $f['nombre'];
                        $u['correo'] = $f['correo'];
                        $u['roles'] = Usuarios::rolesDe([$u['id']])[$u['id']] ?? [];
                        self::$actual = $u;
                    }
                }
            }
        }
        return self::$actual;
    }

    /** Identidad según el token, SIN consultar la base (para rutas muy frecuentes y no sensibles, como la presencia). */
    public static function ligera()
    {
        $h = Http::cabecera('Authorization');
        return ($h !== null && stripos($h, 'Bearer ') === 0) ? Jwt::validar(trim(substr($h, 7))) : null;
    }

    /** 401 sin cuerpo si no hay sesión válida (igual que Spring Security). */
    public static function requerir()
    {
        $u = self::actual();
        if ($u === null) Http::sinContenido(401);
        return $u;
    }

    public static function exigirRol(array $roles)
    {
        $u = self::requerir();
        if (!array_intersect($roles, $u['roles'])) {
            throw NegocioException::prohibido('No tienes permiso para esta acción');
        }
        return $u;
    }

    public static function esAdmin(array $u)
    {
        return in_array('ADMIN', $u['roles'], true);
    }
}
