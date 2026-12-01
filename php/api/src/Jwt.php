<?php

/** JWT propio de la aplicación (HS256, mismo formato que emitía el backend Java). */
class Jwt
{
    const EMISOR = 'gestor-rq';

    public static function b64($datos)
    {
        return rtrim(strtr(base64_encode($datos), '+/', '-_'), '=');
    }

    public static function b64Decodificar($texto)
    {
        $relleno = strlen($texto) % 4;
        if ($relleno) $texto .= str_repeat('=', 4 - $relleno);
        return base64_decode(strtr($texto, '-_', '+/'), true);
    }

    private static function secreto()
    {
        $s = (string) Config::get('JWT_SECRET', '');
        if (strlen($s) < 32) {
            throw new RuntimeException('JWT_SECRET debe definirse con al menos 32 caracteres');
        }
        return $s;
    }

    public static function emitir(array $usuario)
    {
        $ahora = time();
        $claims = [
            'iss' => self::EMISOR,
            'sub' => (string) $usuario['id'],
            'iat' => $ahora,
            'exp' => $ahora + 60 * (int) Config::get('JWT_TTL_MINUTES', 480),
            'correo' => $usuario['correo'],
            'nombre' => $usuario['nombre'],
            'roles' => array_values($usuario['roles']),
        ];
        $cabecera = self::b64(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
        $cuerpo = self::b64(json_encode($claims, JSON_UNESCAPED_UNICODE));
        $firma = self::b64(hash_hmac('sha256', "$cabecera.$cuerpo", self::secreto(), true));
        return "$cabecera.$cuerpo.$firma";
    }

    /** @return array|null datos del usuario si el token es válido y no ha vencido */
    public static function validar($token)
    {
        $partes = explode('.', (string) $token);
        if (count($partes) !== 3) return null;
        list($cabecera, $cuerpo, $firma) = $partes;
        $h = json_decode((string) self::b64Decodificar($cabecera), true);
        if (!is_array($h) || ($h['alg'] ?? '') !== 'HS256') return null; // nunca aceptar "none" ni otros algoritmos
        $esperada = self::b64(hash_hmac('sha256', "$cabecera.$cuerpo", self::secreto(), true));
        if (!hash_equals($esperada, $firma)) return null;
        $c = json_decode((string) self::b64Decodificar($cuerpo), true);
        if (!is_array($c) || ($c['iss'] ?? '') !== self::EMISOR) return null;
        if (!isset($c['exp']) || $c['exp'] < time()) return null;
        if (!isset($c['sub']) || !ctype_digit((string) $c['sub'])) return null;
        return [
            'id' => (int) $c['sub'],
            'correo' => $c['correo'] ?? '',
            'nombre' => $c['nombre'] ?? '',
            'roles' => is_array($c['roles'] ?? null) ? $c['roles'] : [],
        ];
    }
}
