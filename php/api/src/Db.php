<?php

/** Acceso a MySQL con PDO. Todo en UTC (los DATETIME de la base se guardan en UTC, igual que con el backend Java). */
class Db
{
    private static $pdo = null;

    public static function pdo()
    {
        if (self::$pdo !== null) return self::$pdo;

        if (self::esSqlite()) {
            // Demo en vivo (PHP en WebAssembly dentro del navegador): la misma API sobre un archivo SQLite. Ver DialectoSqlite.
            self::$pdo = DialectoSqlite::conectar(Config::get('DB_PATH', __DIR__ . '/../../datos/gestor_rq.sqlite'), [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            ]);
            return self::$pdo;
        }

        $host = Config::get('DB_HOST', 'localhost');
        $puerto = Config::get('DB_PORT', '3306');
        $base = Config::get('DB_NAME', 'gestor_rq');
        $dsn = "mysql:host=$host;port=$puerto;dbname=$base;charset=utf8mb4";
        $opciones = [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false, // enteros nativos en los resultados
        ];
        if (Config::bool('DB_SSL', false)) {
            // Azure MySQL cifra la conexión; no se verifica el certificado del servidor (sin CA local).
            $opciones[PDO::MYSQL_ATTR_SSL_VERIFY_SERVER_CERT] = false;
            $ca = Config::get('DB_SSL_CA');
            $opciones[PDO::MYSQL_ATTR_SSL_CA] = $ca ?: __FILE__;
        }
        self::$pdo = new PDO($dsn, Config::get('DB_USER', 'root'), Config::get('DB_PASSWORD', ''), $opciones);
        self::$pdo->exec("SET time_zone = '+00:00'");
        return self::$pdo;
    }

    /** true si DB_DRIVER=sqlite (la demo en el navegador); por defecto, MySQL. */
    public static function esSqlite()
    {
        return strtolower((string) Config::get('DB_DRIVER', 'mysql')) === 'sqlite';
    }

    /** Prepara y ejecuta. Con SQLite, traduce antes la consulta y adapta parámetros y errores. */
    private static function correr($sql, array $params)
    {
        if (!self::esSqlite()) {
            $st = self::pdo()->prepare($sql);
            $st->execute($params);
            return $st;
        }
        try {
            $st = self::pdo()->prepare(DialectoSqlite::traducir($sql));
            $st->execute(DialectoSqlite::parametros($params));
            return $st;
        } catch (PDOException $e) {
            throw DialectoSqlite::adaptarError($e);
        }
    }

    /** @return array[] filas */
    public static function todas($sql, array $params = [])
    {
        return self::correr($sql, $params)->fetchAll();
    }

    /** @return array|null primera fila */
    public static function una($sql, array $params = [])
    {
        $fila = self::correr($sql, $params)->fetch();
        return $fila === false ? null : $fila;
    }

    /** @return mixed primera columna de la primera fila (null si no hay) */
    public static function valor($sql, array $params = [])
    {
        $fila = self::una($sql, $params);
        return $fila === null ? null : reset($fila);
    }

    /** @return int filas afectadas */
    public static function ejecutar($sql, array $params = [])
    {
        return self::correr($sql, $params)->rowCount();
    }

    /** @return int id autogenerado */
    public static function insertar($sql, array $params = [])
    {
        self::ejecutar($sql, $params);
        return (int) self::pdo()->lastInsertId();
    }

    /** Ejecuta $fn dentro de una transacción; confirma si termina bien y revierte si lanza una excepción. */
    public static function transaccion(callable $fn)
    {
        $pdo = self::pdo();
        if ($pdo->inTransaction()) return $fn();
        $pdo->beginTransaction();
        try {
            $r = $fn();
            $pdo->commit();
            return $r;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }

    /** "?,?,?" para un IN (...). */
    public static function marcas(array $valores)
    {
        return implode(',', array_fill(0, count($valores), '?'));
    }
}
