<?php

/**
 * Punto único para avisar de cambios en un RQ: registra la actividad y guarda la notificación de los involucrados
 * (si corresponde). Los navegadores se enteran consultando /api/eventos/desde (ver Eventos).
 * Debe llamarse DENTRO de la transacción del cambio.
 */
class Notificador
{
    /**
     * @param array $rq         {id, codigo, creado_por}
     * @param bool  $persistente true = además deja una notificación en la campana de los involucrados
     *                          (responsables + creador, menos quien hizo el cambio)
     * @param array $extra      destinatarios adicionales (ej. el recién asignado como responsable)
     */
    public static function cambio(array $rq, $tipo, $mensaje, array $actor, $persistente, array $extra = [])
    {
        $destinatarios = [];
        if ($persistente) {
            foreach (Db::todas('SELECT usuario_id FROM rq_responsables WHERE rq_id = ?', [$rq['id']]) as $r) {
                $destinatarios[(int) $r['usuario_id']] = true;
            }
            $destinatarios[(int) $rq['creado_por']] = true;
            foreach ($extra as $e) $destinatarios[(int) $e] = true;
            unset($destinatarios[(int) $actor['id']]);
        }
        self::emitir($rq, $tipo, $mensaje, $actor, array_keys($destinatarios), $persistente);
    }

    /** Avisa EXACTAMENTE a estos usuarios (ej. los administradores ante una solicitud de eliminación). */
    public static function avisar(array $rq, $tipo, $mensaje, array $actor, array $destinatarios)
    {
        $ids = [];
        foreach ($destinatarios as $d) $ids[(int) $d] = true;
        unset($ids[(int) $actor['id']]);
        self::emitir($rq, $tipo, $mensaje, $actor, array_keys($ids), true);
    }

    private static function emitir(array $rq, $tipo, $mensaje, array $actor, array $destinatarios, $persistir)
    {
        $texto = Util::recortar($mensaje, 400);
        Db::ejecutar('INSERT INTO actividad (rq_id, tipo, mensaje, actor_id) VALUES (?, ?, ?, ?)', [$rq['id'], $tipo, $texto, $actor['id']]);
        if ($persistir) {
            foreach ($destinatarios as $uid) {
                Db::ejecutar('INSERT INTO notificaciones (usuario_id, rq_id, tipo, mensaje, actor_id) VALUES (?, ?, ?, ?, ?)',
                    [$uid, $rq['id'], $tipo, $texto, $actor['id']]);
            }
        }
    }
}
