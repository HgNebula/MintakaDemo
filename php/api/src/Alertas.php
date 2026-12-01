<?php

/**
 * Alertas de plazo: «vence mañana» y «vencido» (referencia: la fecha de fin que fijó el coordinador).
 * El hosting no tiene tareas programadas, así que se calculan AL CONSULTAR (al abrir la app, en el sondeo de eventos y en los
 * indicadores) con un freno: como mucho una revisión cada INTERVALO segundos por servidor. Cada alerta se guarda una sola vez
 * por RQ y plazo (si el coordinador cambia el plazo, la alerta puede volver a salir). Destinatarios: coordinadores y administradores.
 * Solo se avisa de vencimientos de los últimos 14 días (lo anterior se ve en Indicadores; así la primera revisión no inunda la campana).
 */
class Alertas
{
    const INTERVALO = 600; // segundos entre revisiones
    const POR_VENCER = 'RQ_POR_VENCER';
    const VENCIDO = 'RQ_VENCIDO';
    const SOPORTE_ESTANCADO = 'SOPORTE_ESTANCADO';

    /** Revisa solo si tocó (barato: un stat de archivo). $forzar = ignorar el freno (indicadores, pruebas). */
    public static function revisar($forzar = false)
    {
        $marca = sys_get_temp_dir() . '/mintaka_alertas_' . md5(__DIR__);
        if (!$forzar && is_file($marca) && time() - (int) filemtime($marca) < self::INTERVALO) return 0;
        @touch($marca);
        return self::generar();
    }

    public static function generar()
    {
        // GET_LOCK evita que dos peticiones simultáneas dupliquen las alertas
        if ((int) Db::valor("SELECT GET_LOCK('mintaka_alertas', 0)") !== 1) return 0;
        try {
            return self::generarBloqueado();
        } finally {
            Db::valor("SELECT RELEASE_LOCK('mintaka_alertas')");
        }
    }

    private static function generarBloqueado()
    {
        $hoy = Util::hoy();
        $manana = date('Y-m-d', strtotime($hoy . ' +1 day'));
        $gestores = array_map('intval', array_column(Db::todas(
            "SELECT DISTINCT u.id FROM usuarios u JOIN usuario_roles ur ON ur.usuario_id = u.id JOIN roles r ON r.id = ur.rol_id
             WHERE u.activo = 1 AND r.codigo IN ('ADMIN', 'COORDINADOR')"
        ), 'id'));
        if (!$gestores) return 0;

        $rqs = Db::todas(
            "SELECT r.id, r.codigo, r.titulo, r.fecha_fin, r.creado_por FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id
             WHERE r.eliminado_en IS NULL AND e.es_final = 0 AND r.fecha_fin >= ? AND r.fecha_fin <= ?",
            [date('Y-m-d', strtotime($hoy . ' -14 days')), $manana]
        );
        $nuevas = 0;
        foreach ($rqs as $rq) {
            $fin = $rq['fecha_fin'];
            if ($fin < $hoy) {
                $tipo = self::VENCIDO;
                $mensaje = $rq['codigo'] . ' venció el ' . Util::fechaCorta($fin) . ' y sigue sin terminar';
            } elseif ($fin === $manana) {
                $tipo = self::POR_VENCER;
                $mensaje = $rq['codigo'] . ' vence mañana (' . Util::fechaCorta($fin) . ')';
            } else {
                continue; // vence hoy: ya se avisó ayer
            }
            // una sola vez por RQ, tipo y plazo (el plazo va en el mensaje)
            if (Db::una('SELECT 1 FROM actividad WHERE rq_id = ? AND tipo = ? AND mensaje = ? LIMIT 1', [$rq['id'], $tipo, Util::recortar($mensaje, 400)])) continue;
            Db::ejecutar('INSERT INTO actividad (rq_id, tipo, mensaje, actor_id) VALUES (?, ?, ?, NULL)', [$rq['id'], $tipo, Util::recortar($mensaje, 400)]);
            foreach ($gestores as $uid) {
                Db::ejecutar('INSERT INTO notificaciones (usuario_id, rq_id, tipo, mensaje, actor_id) VALUES (?, ?, ?, ?, NULL)',
                    [$uid, $rq['id'], $tipo, Util::recortar($mensaje, 400)]);
            }
            $nuevas++;
        }
        return $nuevas + self::soportesEstancados($gestores);
    }

    /**
     * Un soporte abierto 8 horas o más está «estancado» (y a las 24 h, más aún): avisa a coordinadores y administradores y a la
     * propia persona (puede haberlo olvidado abierto). Una sola vez por soporte y nivel (tabla soporte_avisos).
     */
    private static function soportesEstancados(array $gestores)
    {
        Soportes::asegurar();
        $nuevas = 0;
        $abiertos = Db::todas(
            'SELECT s.id, s.usuario_id, s.titulo, u.nombre, TIMESTAMPDIFF(MINUTE, s.inicio, NOW(6)) AS minutos
             FROM soportes s JOIN usuarios u ON u.id = s.usuario_id
             WHERE s.cierre IS NULL AND s.inicio <= NOW(6) - INTERVAL ' . Soportes::ESTANCADO_MIN . ' MINUTE AND u.activo = 1'
        );
        foreach ($abiertos as $s) {
            $niveles = ['H8' => 'más de 8 horas'];
            if ((int) $s['minutos'] >= Soportes::CRITICO_MIN) $niveles['DIA'] = 'más de 1 día';
            foreach ($niveles as $nivel => $cuanto) {
                if (Db::ejecutar('INSERT IGNORE INTO soporte_avisos (soporte_id, nivel) VALUES (?, ?)', [$s['id'], $nivel]) === 0) continue; // ya avisado
                $titulo = Util::recortar($s['titulo'], 120);
                $dueno = (int) $s['usuario_id'];
                $paraDueno = 'Tu soporte «' . $titulo . '» lleva ' . $cuanto . ' abierto. Si ya terminó, ciérralo (con la imagen del correo de cierre); si sigue trabado, avisa al coordinador desde «Mi trabajo».';
                $paraGestores = $s['nombre'] . ' lleva ' . $cuanto . ' con el soporte «' . $titulo . '»: está estancado, conviene revisarlo.';
                Db::ejecutar('INSERT INTO notificaciones (usuario_id, rq_id, tipo, mensaje, actor_id) VALUES (?, NULL, ?, ?, NULL)', [$dueno, self::SOPORTE_ESTANCADO, Util::recortar($paraDueno, 400)]);
                foreach ($gestores as $uid) {
                    if ($uid === $dueno) continue;
                    Db::ejecutar('INSERT INTO notificaciones (usuario_id, rq_id, tipo, mensaje, actor_id) VALUES (?, NULL, ?, ?, NULL)', [$uid, self::SOPORTE_ESTANCADO, Util::recortar($paraGestores, 400)]);
                }
                $nuevas++;
            }
        }
        return $nuevas;
    }
}
