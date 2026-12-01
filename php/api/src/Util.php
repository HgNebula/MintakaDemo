<?php

/** Utilidades pequeñas compartidas por los módulos. */
class Util
{
    /** DATETIME(6) en UTC → "2026-10-20T15:10:40.168175Z" (o null). */
    public static function iso($dt)
    {
        if ($dt === null || $dt === '') return null;
        $d = DateTime::createFromFormat('Y-m-d H:i:s.u', $dt, new DateTimeZone('UTC'));
        if ($d === false) $d = DateTime::createFromFormat('Y-m-d H:i:s', $dt, new DateTimeZone('UTC'));
        if ($d === false) return null;
        return $d->format('Y-m-d\TH:i:s.u\Z');
    }

    public static function hoy()
    {
        return date('Y-m-d');
    }

    /** Días entre dos fechas Y-m-d (b - a). */
    public static function dias($a, $b)
    {
        return (int) round((strtotime($b . ' UTC') - strtotime($a . ' UTC')) / 86400);
    }

    /** Nombre de usuario para entrar: se recorta, los espacios repetidos se vuelven uno y no distingue mayúsculas («Ana  Pérez» = «ana pérez»). */
    public static function usuario($v)
    {
        return mb_strtolower(trim(preg_replace('/\s+/u', ' ', (string) $v)));
    }

    public static function bool($v)
    {
        return (bool) (int) $v;
    }

    /** Escapa % _ \ para un LIKE ... ESCAPE '\\'. */
    public static function like($texto)
    {
        return '%' . str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], mb_strtolower(trim($texto))) . '%';
    }

    public static function recortar($s, $max)
    {
        if ($s === null) return null;
        return mb_strlen($s) > $max ? mb_substr($s, 0, $max - 3) . '...' : $s;
    }

    /** Fecha "Y-m-d" válida o null (los campos de fecha del cuerpo llegan como texto ISO). */
    public static function fecha($v, $campo = 'fecha')
    {
        if ($v === null || $v === '') return null;
        $d = DateTime::createFromFormat('Y-m-d', (string) $v);
        if ($d === false || $d->format('Y-m-d') !== $v) {
            throw NegocioException::validacion([$campo => 'fecha no válida']);
        }
        return $v;
    }

    /** 2026-10-21 → 21/10/2026 (para mensajes). */
    public static function fechaCorta($f)
    {
        if ($f === null || $f === '') return '—';
        $p = explode('-', substr((string) $f, 0, 10));
        return count($p) === 3 ? $p[2] . '/' . $p[1] . '/' . $p[0] : (string) $f;
    }

    /** Texto o null (cadena vacía = null). */
    public static function textoONulo($v)
    {
        if ($v === null) return null;
        $t = trim((string) $v);
        return $t === '' ? null : $t;
    }
}
