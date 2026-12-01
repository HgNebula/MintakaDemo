<?php

/**
 * Campana (notificaciones), actividad global y "tiempo real".
 * El tiempo real es por consultas periódicas (el navegador pregunta cada pocos segundos qué hay nuevo), porque un hosting PHP
 * no mantiene conexiones abiertas. Los eventos se derivan de las tablas actividad y notificaciones, así que no hace falta
 * ningún servicio adicional.
 */
class Notificaciones
{
    private static function limite($defecto)
    {
        return min(max((int) Http::consulta('limite', $defecto), 1), 100);
    }

    /** Todo lo que pasa en la plataforma (incluidos tus propios cambios), del más reciente al más antiguo. */
    public static function actividad($p, $u)
    {
        $filas = Db::todas('SELECT id, rq_id, tipo, mensaje, creado_en FROM actividad ORDER BY creado_en DESC, id DESC LIMIT ' . self::limite(40));
        Http::json(array_map(function ($a) {
            return ['id' => (int) $a['id'], 'rqId' => $a['rq_id'] === null ? null : (int) $a['rq_id'], 'tipo' => $a['tipo'],
                'mensaje' => $a['mensaje'], 'creadoEn' => Util::iso($a['creado_en'])];
        }, $filas));
    }

    public static function listar($p, $u)
    {
        $filas = Db::todas('SELECT * FROM notificaciones WHERE usuario_id = ? ORDER BY creado_en DESC, id DESC LIMIT ' . self::limite(30), [$u['id']]);
        Http::json(array_map(function ($n) {
            return ['id' => (int) $n['id'], 'rqId' => $n['rq_id'] === null ? null : (int) $n['rq_id'], 'tipo' => $n['tipo'],
                'mensaje' => $n['mensaje'], 'leida' => Util::bool($n['leida']), 'creadoEn' => Util::iso($n['creado_en'])];
        }, $filas));
    }

    public static function noLeidas($p, $u)
    {
        Http::json(['cantidad' => (int) Db::valor('SELECT COUNT(*) FROM notificaciones WHERE usuario_id = ? AND leida = 0', [$u['id']])]);
    }

    public static function leida($p, $u)
    {
        Db::ejecutar('UPDATE notificaciones SET leida = 1 WHERE id = ? AND usuario_id = ?', [(int) $p['id'], $u['id']]);
        Http::sinContenido();
    }

    public static function leerTodas($p, $u)
    {
        Db::ejecutar('UPDATE notificaciones SET leida = 1 WHERE usuario_id = ? AND leida = 0', [$u['id']]);
        Http::sinContenido();
    }

    /**
     * Qué pasó desde la última consulta. Sin parámetros devuelve solo los marcadores actuales (primera consulta).
     * ?actividad=<último id de actividad visto>&notificacion=<último id de notificación visto>
     */
    public static function eventosDesde($p, $u)
    {
        Alertas::revisar(); // alertas de plazo y de soportes estancados: sin tareas programadas, se revisan al consultar (con freno)
        $tope = 200;
        $maxActividad = (int) Db::valor('SELECT COALESCE(MAX(id), 0) FROM actividad');
        $maxNotif = (int) Db::valor('SELECT COALESCE(MAX(id), 0) FROM notificaciones WHERE usuario_id = ?', [$u['id']]);
        $desdeA = Http::consulta('actividad');
        $desdeN = Http::consulta('notificacion');
        if ($desdeA === null || $desdeN === null || !ctype_digit((string) $desdeA) || !ctype_digit((string) $desdeN)) {
            Http::json(['actividad' => $maxActividad, 'notificacion' => $maxNotif, 'cambios' => [], 'notificaciones' => [], 'exceso' => false]);
        }

        $cambios = Db::todas(
            "SELECT x.id, x.tipo, x.rq_id, r.codigo, x.actor_id, a.nombre AS actor, x.mensaje
             FROM actividad x LEFT JOIN requerimientos r ON r.id = x.rq_id LEFT JOIN usuarios a ON a.id = x.actor_id
             WHERE x.id > ? ORDER BY x.id ASC LIMIT $tope",
            [(int) $desdeA]
        );
        $notifs = Db::todas(
            "SELECT x.id, x.tipo, x.rq_id, r.codigo, x.actor_id, a.nombre AS actor, x.mensaje
             FROM notificaciones x LEFT JOIN requerimientos r ON r.id = x.rq_id LEFT JOIN usuarios a ON a.id = x.actor_id
             WHERE x.usuario_id = ? AND x.id > ? ORDER BY x.id ASC LIMIT $tope",
            [$u['id'], (int) $desdeN]
        );

        $evento = function ($f) {
            return ['tipo' => $f['tipo'], 'rqId' => $f['rq_id'] === null ? null : (int) $f['rq_id'], 'codigo' => $f['codigo'],
                'actorId' => $f['actor_id'] === null ? null : (int) $f['actor_id'], 'actor' => $f['actor'] ?? '?', 'mensaje' => $f['mensaje']];
        };
        $ultimaA = $cambios ? (int) end($cambios)['id'] : (int) $desdeA;
        $ultimaN = $notifs ? (int) end($notifs)['id'] : (int) $desdeN;
        Http::json([
            'actividad' => $ultimaA,
            'notificacion' => $ultimaN,
            'cambios' => array_map($evento, $cambios),
            'notificaciones' => array_map($evento, $notifs),
            'exceso' => count($cambios) >= $tope || count($notifs) >= $tope,
        ]);
    }
}
