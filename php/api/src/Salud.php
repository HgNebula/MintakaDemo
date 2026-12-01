<?php

/**
 * GET /api/salud — diagnóstico del servidor para el primer despliegue: versión de PHP, extensiones, conexión a la base,
 * almacenamiento y límites de subida. Público a propósito y sin secretos (no muestra claves, hosts ni usuarios).
 */
class Salud
{
    private static $MENSAJES_DB = [
        1045 => 'usuario o contraseña rechazados',
        1044 => 'el usuario no tiene permiso sobre la base',
        1049 => 'la base de datos no existe',
        2002 => 'no se alcanza el servidor MySQL (¿firewall o nombre incorrecto?)',
        2006 => 'el servidor MySQL cerró la conexión',
        9002 => 'conexión rechazada',
    ];

    public static function diagnostico($p, $u)
    {
        $extensiones = [];
        foreach (['pdo_mysql', 'curl', 'openssl', 'mbstring', 'json', 'fileinfo', 'zlib', 'simplexml'] as $e) $extensiones[$e] = extension_loaded($e);

        $db = ['ok' => false, 'detalle' => null];
        try {
            Db::valor('SELECT 1');
            $db['ok'] = true;
            $db['tablas'] = (int) Db::valor("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE()");
            $db['cifrado'] = (Db::una("SHOW SESSION STATUS LIKE 'Ssl_cipher'")['Value'] ?? '') !== '';
        } catch (Throwable $e) {
            $codigo = $e instanceof PDOException && isset($e->errorInfo[1]) ? (int) $e->errorInfo[1] : (int) $e->getCode();
            error_log('Diagnóstico: error de base de datos: ' . $e->getMessage());
            $db['detalle'] = 'error ' . $codigo . ': ' . (self::$MENSAJES_DB[$codigo] ?? 'ver el registro de errores de PHP');
        }

        $tipo = (string) Config::get('STORAGE_TIPO', 'local');
        $almacenamiento = ['tipo' => $tipo, 'configurado' => $tipo === 'azure-blob'
            ? strpos((string) Config::get('AZURE_STORAGE_CONNECTION_STRING', ''), 'AccountKey=') !== false
            : true];

        $acceso = ['microsoft' => Microsoft::habilitado(), 'piloto' => strlen((string) Config::get('ACCESO_PILOTO_CLAVE', '')) >= 8 && !Microsoft::habilitado(), // con Microsoft el piloto se apaga solo
            'dev' => Config::bool('DEV_LOGIN', false)];

        $limites = ['upload_max_filesize' => ini_get('upload_max_filesize'), 'post_max_size' => ini_get('post_max_size'),
            'memory_limit' => ini_get('memory_limit')];
        $aMb = function ($v) { $n = (int) $v; $u = strtolower(substr(trim((string) $v), -1)); return $u === 'g' ? $n * 1024 : ($u === 'k' ? $n / 1024 : ($u === 'm' ? $n : $n / 1048576)); };

        $problemas = [];
        if (version_compare(PHP_VERSION, '7.4', '<')) $problemas[] = 'PHP ' . PHP_VERSION . ' es demasiado antiguo (se necesita 7.4 o más)';
        foreach ($extensiones as $e => $cargada) if (!$cargada && !in_array($e, ['fileinfo', 'zlib', 'simplexml'], true)) $problemas[] = "falta la extensión PHP $e";
        if (strlen((string) Config::get('JWT_SECRET', '')) < 32) $problemas[] = 'JWT_SECRET falta o tiene menos de 32 caracteres';
        if (!$db['ok']) $problemas[] = 'sin conexión a la base de datos: ' . $db['detalle'];
        if ($db['ok'] && $db['tablas'] < 15) $problemas[] = 'la base casi no tiene tablas (¿se aplicaron las migraciones?)';
        if ($db['ok'] && $db['tablas'] >= 15) {
            try {
                if (!Db::una("SHOW COLUMNS FROM usuarios LIKE 'password_hash'")) {
                    $problemas[] = 'faltan las contraseñas personales en la base: ejecuta backend/src/main/resources/db/migration/V9__password_usuarios.sql (HeidiSQL, sobre gestor_rq)';
                }
                if (!Db::una("SHOW COLUMNS FROM rq_checklist LIKE 'responsable_id'")) {
                    $problemas[] = 'faltan los responsables de los puntos del checklist: ejecuta backend/src/main/resources/db/migration/V13__checklist_responsable.sql (HeidiSQL, sobre gestor_rq)';
                }
                if (!Db::una("SELECT 1 FROM roles WHERE codigo = 'COORDINADOR'")) {
                    $problemas[] = 'falta el rol COORDINADOR en la base: ejecuta backend/src/main/resources/db/migration/V8__rol_coordinador_y_flujo.sql (en HeidiSQL, sobre gestor_rq)';
                }
                if (!Db::una("SHOW COLUMNS FROM requerimientos LIKE 'terminado_en'") || !Db::una("SELECT 1 FROM roles WHERE codigo = 'COMERCIAL'")
                    || !Db::una("SELECT 1 FROM estados WHERE codigo = 'ASIGNADO'")) {
                    $problemas[] = 'falta la migración V10 (rol COMERCIAL, estados Asignado y En desarrollo): ejecuta backend/src/main/resources/db/migration/V10__comercial_asignacion_y_estados.sql en HeidiSQL sobre gestor_rq ANTES de usar esta versión';
                }
                if (!Db::una("SHOW TABLES LIKE 'rq_fases'")) {
                    $problemas[] = 'falta la migración V11 (fases de RQ): ejecuta backend/src/main/resources/db/migration/V11__fases_de_rq.sql en HeidiSQL sobre gestor_rq ANTES de usar esta versión';
                }
                if (!Db::una("SHOW TABLES LIKE 'soportes'")) {
                    $problemas[] = 'falta la migración V12 (soportes): ejecuta backend/src/main/resources/db/migration/V12__soportes.sql en HeidiSQL sobre gestor_rq ANTES de usar esta versión';
                }
            } catch (Throwable $e) {
                $problemas[] = 'no se pudo comprobar la migración V8';
            }
        }
        if (!$almacenamiento['configurado']) $problemas[] = 'falta AZURE_STORAGE_CONNECTION_STRING';
        if ($tipo === 'local') {
            $raiz = (string) Config::get('STORAGE_ROOT', __DIR__ . '/../../storage');
            if (!is_dir($raiz) && !@mkdir($raiz, 0775, true)) $problemas[] = "no existe y no se pudo crear la carpeta de archivos (STORAGE_ROOT = $raiz): crea la carpeta o cambia la ruta";
            elseif (!is_writable($raiz)) $problemas[] = "la carpeta de archivos no es escribible (STORAGE_ROOT = $raiz): revisa los permisos";
            elseif (strpos(str_replace('\\', '/', realpath($raiz) ?: $raiz), str_replace('\\', '/', realpath(__DIR__ . '/../..') ?: '/////')) === 0) {
                $problemas[] = 'STORAGE_ROOT está DENTRO de la carpeta de la aplicación: al subir una versión nueva por WinSCP podrías perder los archivos. Usa una carpeta fuera (p. ej. /home/mintaka-archivos)';
            }
        }
        if ($aMb($limites['upload_max_filesize']) < 8 || $aMb($limites['post_max_size']) < 9) {
            $problemas[] = 'los límites de subida de PHP (' . $limites['upload_max_filesize'] . ' / ' . $limites['post_max_size'] . ') son menores que 8 MB; revisa api/.user.ini (puede tardar unos minutos en aplicarse)';
        }
        if (!$acceso['microsoft'] && !$acceso['piloto'] && !$acceso['dev']) $problemas[] = 'no hay ningún método de acceso configurado (Microsoft, piloto o desarrollo)';
        if ($acceso['dev']) $problemas[] = 'DEV_LOGIN está activo: cualquiera podría entrar como administrador. Desactívalo en un servidor accesible por otros';

        Http::json([
            'ok' => count($problemas) === 0,
            'problemas' => $problemas,
            'php' => PHP_VERSION,
            'extensiones' => $extensiones,
            'intl' => class_exists('Normalizer'),
            'baseDeDatos' => $db,
            'almacenamiento' => $almacenamiento,
            'acceso' => $acceso,
            'limites' => $limites,
            'zonaHoraria' => date_default_timezone_get(),
            'horaServidor' => date('c'),
        ]);
    }
}
