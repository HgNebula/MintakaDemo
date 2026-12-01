<?php

/** Petición y respuesta HTTP. */
class Http
{
    private static $cuerpo = false;

    public static function metodo()
    {
        return strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
    }

    /** Ruta de la API a partir de "/api" (el sitio puede vivir en una subcarpeta, p. ej. /mintakarq/api/...). */
    public static function ruta()
    {
        // Hosting sin reescritura de URL: el frontend llama a api/index.php?_r=/api/rqs/3&… y la ruta viaja en "_r".
        $r = self::consulta('_r');
        if ($r !== null && strpos($r, '/api/') === 0) {
            return rtrim($r, '/') === '' ? '/' : rtrim($r, '/');
        }
        $uri = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
        $uri = rawurldecode($uri);
        $pos = strpos($uri, '/api/');
        if ($pos === false) {
            $pos = (substr($uri, -4) === '/api') ? strlen($uri) - 4 : false;
        }
        $ruta = $pos === false ? $uri : substr($uri, $pos);
        return rtrim($ruta, '/') === '' ? '/' : rtrim($ruta, '/');
    }

    /** Todos los valores de un parámetro de la URL (admite repetidos: ?clienteId=1&clienteId=2). */
    public static function consultaTodos($nombre)
    {
        $valores = [];
        $qs = $_SERVER['QUERY_STRING'] ?? '';
        if ($qs === '') return $valores;
        foreach (explode('&', $qs) as $par) {
            if ($par === '') continue;
            $kv = explode('=', $par, 2);
            if (urldecode($kv[0]) === $nombre) $valores[] = urldecode($kv[1] ?? '');
        }
        return $valores;
    }

    public static function consulta($nombre, $defecto = null)
    {
        $v = self::consultaTodos($nombre);
        return $v ? end($v) : $defecto;
    }

    public static function consultaEnteros($nombre)
    {
        $res = [];
        foreach (self::consultaTodos($nombre) as $v) {
            foreach (explode(',', $v) as $x) {
                if (trim($x) !== '' && is_numeric($x)) $res[] = (int) $x;
            }
        }
        return $res;
    }

    public static function consultaBool($nombre, $defecto)
    {
        $v = self::consulta($nombre);
        if ($v === null) return $defecto;
        return strtolower($v) === 'true';
    }

    /** Cuerpo JSON como objeto (stdClass): así un {} del editor no se convierte en [] al volver a codificarlo. */
    public static function cuerpo()
    {
        if (self::$cuerpo === false) {
            $crudo = file_get_contents('php://input');
            $datos = $crudo === '' || $crudo === false ? null : json_decode($crudo);
            if ($crudo !== '' && $crudo !== false && json_last_error() !== JSON_ERROR_NONE) {
                throw new NegocioException(400, 'JSON_INVALIDO', 'El cuerpo de la petición no es JSON válido');
            }
            self::$cuerpo = is_object($datos) ? $datos : new stdClass();
        }
        return self::$cuerpo;
    }

    /**
     * IP del cliente. Detrás del proxy de Azure, REMOTE_ADDR es la del proxy (la misma para todos): se usa la última entrada de
     * X-Forwarded-For, que es la que añadió el proxy de confianza (las anteriores las puede escribir el propio cliente).
     */
    public static function ipCliente()
    {
        $xff = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
        if ($xff !== '') {
            $partes = array_map('trim', explode(',', $xff));
            $ip = preg_replace('/:\d+$/', '', end($partes)); // Azure añade el puerto: 1.2.3.4:5678
            if (filter_var(trim($ip, '[]'), FILTER_VALIDATE_IP)) return trim($ip, '[]');
        }
        return $_SERVER['REMOTE_ADDR'] ?? '?';
    }

    public static function cabecera($nombre)
    {
        $clave = 'HTTP_' . strtoupper(str_replace('-', '_', $nombre));
        if (isset($_SERVER[$clave])) return $_SERVER[$clave];
        if (strtolower($nombre) === 'authorization') {
            // Algunos servidores web consumen "Authorization" antes de PHP: el frontend envía también X-Authorization.
            if (isset($_SERVER['HTTP_X_AUTHORIZATION'])) return $_SERVER['HTTP_X_AUTHORIZATION'];
            if (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) return $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
            if (function_exists('getallheaders')) {
                foreach (getallheaders() as $k => $v) if (strtolower($k) === 'authorization') return $v;
            }
        }
        return null;
    }

    public static function json($datos, $status = 200)
    {
        http_response_code($status);
        header('Content-Type: application/json;charset=UTF-8');
        header('Cache-Control: no-cache, no-store, must-revalidate');
        header('X-Content-Type-Options: nosniff');
        echo json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION | JSON_INVALID_UTF8_SUBSTITUTE);
        exit;
    }

    public static function sinContenido($status = 204)
    {
        http_response_code($status);
        exit;
    }

    public static function error($status, $codigo, $mensaje, $campos = null)
    {
        self::json(['codigo' => $codigo, 'mensaje' => $mensaje, 'campos' => $campos], $status);
    }
}
