<?php

/**
 * Permite que la API, escrita para MySQL, funcione también sobre SQLite (DB_DRIVER=sqlite).
 *
 * Para qué: la DEMO EN VIVO del portafolio corre esta misma API PHP dentro del navegador (PHP compilado a WebAssembly con
 * php-wasm). Ahí no hay servidor MySQL, pero sí SQLite. En vez de reescribir las consultas, se traducen al vuelo las pocas
 * construcciones propias de MySQL y se registran como funciones de SQLite las que faltan (NOW, TIMESTAMPDIFF, DATEDIFF…).
 *
 * No es un traductor general de SQL: cubre exactamente lo que usa esta API (lo verifica php/tests/escenario.php).
 */
class DialectoSqlite
{
    /** Clave de conflicto de cada tabla que usa INSERT … ON DUPLICATE KEY UPDATE (SQLite pide nombrarla). */
    const CLAVES_UPSERT = [
        'usuario_fotos' => 'usuario_id',
        'presencia' => 'usuario_id',
        'soporte_evidencias' => 'soporte_id',
        'rq_solicitud' => 'rq_id',
    ];

    const UNIDADES = 'MICROSECOND|SECOND|MINUTE|HOUR|DAY|WEEK|MONTH|YEAR';

    private static $cache = [];

    /** Abre la base SQLite con las funciones de MySQL que la API necesita. */
    public static function conectar($ruta, array $opciones)
    {
        $pdo = new PDO('sqlite:' . $ruta, null, null, $opciones);
        $pdo->exec('PRAGMA foreign_keys = ON');
        $pdo->exec('PRAGMA busy_timeout = 5000');
        self::registrarFunciones($pdo);
        return $pdo;
    }

    public static function registrarFunciones(PDO $pdo)
    {
        // Fecha y hora actual en UTC con microsegundos, como NOW(6) con time_zone = '+00:00'.
        $pdo->sqliteCreateFunction('NOW', function ($precision = 0) { return self::ahora((int) $precision); }, -1);
        $pdo->sqliteCreateFunction('CURDATE', function () { return gmdate('Y-m-d'); }, 0);
        $pdo->sqliteCreateFunction('SUMAR_INTERVALO', function ($fecha, $cantidad, $unidad) {
            return self::sumar($fecha, (int) $cantidad, $unidad);
        }, 3);
        $pdo->sqliteCreateFunction('TIMESTAMPDIFF', function ($unidad, $desde, $hasta) {
            if ($desde === null || $hasta === null) return null;
            $us = self::microsegundos($hasta) - self::microsegundos($desde);
            $div = ['MICROSECOND' => 1, 'SECOND' => 1e6, 'MINUTE' => 60e6, 'HOUR' => 3600e6, 'DAY' => 86400e6, 'WEEK' => 604800e6];
            if (!isset($div[$unidad])) throw new InvalidArgumentException("TIMESTAMPDIFF: unidad $unidad no soportada");
            // MySQL trunca hacia cero. MICROSECOND se devuelve como real: la API lo divide (… / 1000000) y en SQLite
            // entero / entero sería una división entera.
            return $unidad === 'MICROSECOND' ? (float) $us : (int) ($us / $div[$unidad]);
        }, 3);
        $pdo->sqliteCreateFunction('DATEDIFF', function ($a, $b) {
            if ($a === null || $b === null) return null;
            return (int) round((strtotime(substr($a, 0, 10) . ' UTC') - strtotime(substr($b, 0, 10) . ' UTC')) / 86400);
        }, 2);
        // Bloqueos con nombre: SQLite atiende una escritura a la vez, así que siempre se concede.
        $pdo->sqliteCreateFunction('GET_LOCK', function () { return 1; }, -1);
        $pdo->sqliteCreateFunction('RELEASE_LOCK', function () { return 1; }, -1);
        $pdo->sqliteCreateFunction('DATABASE', function () { return 'main'; }, 0);
    }

    /** Convierte una consulta de MySQL a SQLite (con caché: la API repite las mismas consultas). */
    public static function traducir($sql)
    {
        if (isset(self::$cache[$sql])) return self::$cache[$sql];
        $original = $sql;

        // Tablas que la API crea «si faltan»: en SQLite ya vienen en el esquema.
        if (preg_match('/^\s*CREATE TABLE IF NOT EXISTS/i', $sql)) return self::$cache[$original] = 'SELECT 1';

        // Consultas al catálogo de MySQL.
        if (stripos($sql, 'information_schema.KEY_COLUMN_USAGE') !== false && preg_match("/REFERENCED_TABLE_NAME = '(\w+)'/", $sql, $m)) {
            $sql = "SELECT m.name AS t, f.\"from\" AS c FROM sqlite_master m JOIN pragma_foreign_key_list(m.name) f
                    WHERE m.type = 'table' AND f.\"table\" = '{$m[1]}'";
            return self::$cache[$original] = $sql;
        }
        if (stripos($sql, 'information_schema.tables') !== false) {
            return self::$cache[$original] = "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'";
        }

        $sql = str_replace('`', '"', $sql);
        // LIKE … ESCAPE '\\': en MySQL la barra escapa la barra (un carácter); en SQLite no, serían dos.
        $sql = str_replace("ESCAPE '\\\\'", "ESCAPE '\\'", $sql);
        $sql = preg_replace('/\s+FOR UPDATE\b/i', '', $sql);                  // SQLite bloquea la base entera al escribir
        $sql = preg_replace('/\bINSERT IGNORE INTO\b/i', 'INSERT OR IGNORE INTO', $sql);
        $sql = preg_replace('/\b(?:CURRENT_TIMESTAMP|UTC_TIMESTAMP)\((\d*)\)/i', 'NOW($1)', $sql);
        $sql = preg_replace('/(?<![\w.])LEAST\(/i', 'MIN(', $sql);            // MIN/MAX con varios argumentos = LEAST/GREATEST
        $sql = preg_replace('/(?<![\w.])GREATEST\(/i', 'MAX(', $sql);
        $sql = preg_replace('/\bTIMESTAMPDIFF\(\s*(' . self::UNIDADES . ')\s*,/i', "TIMESTAMPDIFF('$1',", $sql);

        // fecha ± INTERVAL n UNIDAD  →  SUMAR_INTERVALO(fecha, ±n, 'UNIDAD')
        $sql = preg_replace_callback(
            '/(NOW\(\d*\)|[A-Za-z_][\w.]*)\s*([+-])\s*INTERVAL\s+(\d+|\?)\s+(' . self::UNIDADES . ')\b/i',
            function ($m) {
                $n = $m[3] === '?' ? '?' : (int) $m[3];
                $signo = $m[2] === '-' ? '-' : '';
                $cantidad = $n === '?' ? ($signo ? '-(?)' : '?') : $signo . $n;
                return "SUMAR_INTERVALO({$m[1]}, $cantidad, '" . strtoupper($m[4]) . "')";
            },
            $sql
        );

        // INSERT … ON DUPLICATE KEY UPDATE c = VALUES(c)  →  INSERT … ON CONFLICT(clave) DO UPDATE SET c = excluded.c
        if (stripos($sql, 'ON DUPLICATE KEY UPDATE') !== false) {
            if (!preg_match('/INSERT\s+INTO\s+"?(\w+)"?/i', $sql, $m) || !isset(self::CLAVES_UPSERT[$m[1]])) {
                throw new RuntimeException('DialectoSqlite: falta la clave de conflicto para ' . ($m[1] ?? '?'));
            }
            $sql = preg_replace('/ON DUPLICATE KEY UPDATE/i', 'ON CONFLICT(' . self::CLAVES_UPSERT[$m[1]] . ') DO UPDATE SET', $sql);
            $sql = preg_replace('/\bVALUES\((\w+)\)/i', 'excluded.$1', $sql);
        }

        return self::$cache[$original] = $sql;
    }

    /**
     * Ajusta los parámetros a como los guarda MySQL: PDO envía true/false como "1"/"" y SQLite guardaría el texto vacío
     * en vez de 0.
     */
    public static function parametros(array $params)
    {
        foreach ($params as $k => $v) {
            if (is_bool($v)) $params[$k] = $v ? 1 : 0;
        }
        return $params;
    }

    /**
     * La API reconoce algunos errores por su número de MySQL (errorInfo[1]). Se traducen los equivalentes de SQLite para
     * que el resto del código no tenga que saber qué base hay debajo.
     */
    public static function adaptarError(PDOException $e)
    {
        $msg = $e->getMessage();
        $codigo = null;
        if (stripos($msg, 'FOREIGN KEY constraint failed') !== false) $codigo = 1451;
        elseif (stripos($msg, 'UNIQUE constraint failed') !== false) $codigo = 1062;
        elseif (stripos($msg, 'no such table') !== false) $codigo = 1146;
        elseif (stripos($msg, 'no such column') !== false) $codigo = 1054;
        if ($codigo !== null) {
            $info = is_array($e->errorInfo) ? $e->errorInfo : ['23000', 0, $msg];
            $info[1] = $codigo;
            $e->errorInfo = $info;
        }
        return $e;
    }

    // ------------------------------------------------------------------------------------------------ fechas

    private static function ahora($precision)
    {
        $t = microtime(true);
        $base = gmdate('Y-m-d H:i:s', (int) $t);
        if ($precision <= 0) return $base;
        $fraccion = substr(sprintf('%06d', (int) (($t - floor($t)) * 1e6)), 0, min(6, $precision));
        return $base . '.' . $fraccion;
    }

    /** "2026-12-04 10:20:30.123456" → microsegundos desde 1970 (UTC). */
    private static function microsegundos($fecha)
    {
        $fecha = (string) $fecha;
        $seg = strtotime(substr($fecha, 0, 19) . ' UTC');
        $us = 0;
        if (preg_match('/\.(\d+)$/', $fecha, $m)) $us = (int) str_pad(substr($m[1], 0, 6), 6, '0');
        return $seg * 1000000 + $us;
    }

    private static function sumar($fecha, $cantidad, $unidad)
    {
        if ($fecha === null) return null;
        $fecha = (string) $fecha;
        $soloFecha = strlen($fecha) === 10;
        $fraccion = preg_match('/(\.\d+)$/', $fecha, $m) ? $m[1] : '';
        $d = new DateTime(substr($fecha, 0, 19), new DateTimeZone('UTC'));
        $mapa = ['SECOND' => 'second', 'MINUTE' => 'minute', 'HOUR' => 'hour', 'DAY' => 'day', 'WEEK' => 'week', 'MONTH' => 'month', 'YEAR' => 'year'];
        if ($unidad === 'MICROSECOND') {
            $us = self::microsegundos($fecha) + $cantidad;
            $seg = intdiv($us, 1000000);
            return gmdate('Y-m-d H:i:s', $seg) . '.' . sprintf('%06d', $us - $seg * 1000000);
        }
        $d->modify(($cantidad >= 0 ? '+' : '') . $cantidad . ' ' . $mapa[$unidad]);
        return $soloFecha ? $d->format('Y-m-d') : $d->format('Y-m-d H:i:s') . $fraccion;
    }
}
