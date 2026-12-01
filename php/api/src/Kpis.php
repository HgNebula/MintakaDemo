<?php

/**
 * Indicadores del área de desarrollo (solo coordinador y administrador): cómo va todo, quién está libre u ocupado y dónde hay cuellos de botella.
 * Son consultas agregadas (pocas y ligeras: el hosting se comparte con otras aplicaciones). Se calculan al pedirlos; el frontend no refresca antes de 60 s.
 *
 * Carga de una persona = RQs suyos en Asignado + En desarrollo (En Calidad espera al coordinador, no cuenta como carga).
 *   0 → LIBRE · 1..LIMITE_CARGA → NORMAL · más de LIMITE_CARGA → SATURADO (cuello de botella).
 */
class Kpis
{
    const LIMITE_CARGA = 5;
    const DIAS_SIN_MOVIMIENTO = 5;
    const LIMITE_LISTAS = 30;

    public static function resumen($p, $u)
    {
        Alertas::revisar(true);
        $hoy = Util::hoy();
        $manana = date('Y-m-d', strtotime($hoy . ' +1 day'));

        // ---- por estado
        $estados = Db::todas(
            'SELECT e.id, e.codigo, e.nombre, e.color, e.es_final, COUNT(r.id) AS n
             FROM estados e LEFT JOIN requerimientos r ON r.estado_actual_id = e.id AND r.eliminado_en IS NULL
             GROUP BY e.id, e.codigo, e.nombre, e.color, e.es_final, e.orden ORDER BY e.orden'
        );
        $porEstado = [];
        $activos = 0;
        $terminados = 0;
        $sinAsignar = 0;
        foreach ($estados as $e) {
            $n = (int) $e['n'];
            $porEstado[] = ['codigo' => $e['codigo'], 'nombre' => $e['nombre'], 'color' => $e['color'], 'cantidad' => $n];
            if (Util::bool($e['es_final'])) $terminados += $n;
            else $activos += $n;
            if ($e['codigo'] === 'PENDIENTE') $sinAsignar = $n;
        }

        // ---- plazos (solo RQs no terminados con fecha de fin)
        $filasPlazo = Db::todas(
            'SELECT r.id, r.codigo, r.titulo, r.fecha_fin, e.nombre AS estado, e.color AS estado_color
             FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id
             WHERE r.eliminado_en IS NULL AND e.es_final = 0 AND r.fecha_fin IS NOT NULL AND r.fecha_fin <= ?
             ORDER BY r.fecha_fin ASC, r.id ASC LIMIT ' . (self::LIMITE_LISTAS * 2),
            [$manana]
        );
        $sinMov = Db::todas(
            'SELECT r.id, r.codigo, r.titulo, r.actualizado_en, e.nombre AS estado, e.color AS estado_color
             FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id
             WHERE r.eliminado_en IS NULL AND e.codigo IN (\'ASIGNADO\', \'EN_DESARROLLO\') AND r.actualizado_en < ?
             ORDER BY r.actualizado_en ASC LIMIT ' . self::LIMITE_LISTAS,
            [date('Y-m-d H:i:s', strtotime('-' . self::DIAS_SIN_MOVIMIENTO . ' days'))]
        );

        // responsables de los RQs que se listan (una sola consulta)
        $ids = array_unique(array_merge(array_column($filasPlazo, 'id'), array_column($sinMov, 'id')));
        $resp = [];
        if ($ids) {
            foreach (Db::todas('SELECT x.rq_id, u.id, u.nombre FROM rq_responsables x JOIN usuarios u ON u.id = x.usuario_id WHERE x.rq_id IN (' . Db::marcas($ids) . ')', array_values($ids)) as $f) {
                $resp[(int) $f['rq_id']][] = ['usuarioId' => (int) $f['id'], 'nombre' => $f['nombre']];
            }
        }
        $dto = function ($f, array $extra) use ($resp) {
            return array_merge(['id' => (int) $f['id'], 'codigo' => $f['codigo'], 'titulo' => $f['titulo'], 'estado' => $f['estado'],
                'estadoColor' => $f['estado_color'], 'responsables' => $resp[(int) $f['id']] ?? []], $extra);
        };
        $vencidos = [];
        $porVencer = [];
        foreach ($filasPlazo as $f) {
            if ($f['fecha_fin'] < $hoy) {
                $vencidos[] = $dto($f, ['fechaFin' => $f['fecha_fin'], 'diasVencido' => Util::dias($f['fecha_fin'], $hoy)]);
            } else {
                $porVencer[] = $dto($f, ['fechaFin' => $f['fecha_fin'], 'vencePronto' => $f['fecha_fin'] === $hoy ? 'hoy' : 'mañana']);
            }
        }
        $totalVencidos = (int) Db::valor(
            'SELECT COUNT(*) FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id
             WHERE r.eliminado_en IS NULL AND e.es_final = 0 AND r.fecha_fin < ?', [$hoy]
        );
        $sinMovimiento = array_map(function ($f) use ($dto, $hoy) {
            return $dto($f, ['diasSinMovimiento' => Util::dias(substr($f['actualizado_en'], 0, 10), $hoy)]);
        }, $sinMov);

        // ---- carga por persona: desarrolladores (aunque estén libres) y cualquiera con trabajo activo
        $personas = Db::todas(
            "SELECT u.id, u.nombre,
                    MAX(ro.codigo = 'DESARROLLADOR') AS es_dev,
                    SUM(e.codigo = 'ASIGNADO') AS asignados,
                    SUM(e.codigo = 'EN_DESARROLLO') AS en_desarrollo,
                    SUM(e.codigo = 'CALIDAD') AS en_calidad,
                    SUM(e.es_final = 0 AND r.fecha_fin < ?) AS vencidos,
                    MIN(CASE WHEN e.es_final = 0 THEN r.fecha_fin END) AS proximo_fin
             FROM usuarios u
             LEFT JOIN usuario_roles ur ON ur.usuario_id = u.id LEFT JOIN roles ro ON ro.id = ur.rol_id
             LEFT JOIN rq_responsables x ON x.usuario_id = u.id
             LEFT JOIN requerimientos r ON r.id = x.rq_id AND r.eliminado_en IS NULL
             LEFT JOIN estados e ON e.id = r.estado_actual_id
             WHERE u.activo = 1
             GROUP BY u.id, u.nombre
             HAVING es_dev = 1 OR SUM(e.codigo IN ('ASIGNADO', 'EN_DESARROLLO', 'CALIDAD')) > 0
                 OR u.id IN (SELECT responsable_id FROM rq_fases WHERE estado IN ('ASIGNADO', 'EN_DESARROLLO') AND responsable_id IS NOT NULL)
             ORDER BY u.nombre",
            [$hoy]
        );
        // fases activas por persona (cada fase asignada cuenta como una unidad de trabajo) y soportes del mes
        $fasesDe = [];
        foreach (Db::todas(
            "SELECT f.responsable_id, COUNT(*) AS n, SUM(f.fecha_fin < ?) AS vencidas, MIN(f.fecha_fin) AS proximo
             FROM rq_fases f JOIN requerimientos r ON r.id = f.rq_id AND r.eliminado_en IS NULL
             WHERE f.responsable_id IS NOT NULL AND f.estado IN ('ASIGNADO', 'EN_DESARROLLO') GROUP BY f.responsable_id", [$hoy]) as $a) {
            $fasesDe[(int) $a['responsable_id']] = $a;
        }
        $soportesDe = [];
        foreach (Db::todas(
            'SELECT usuario_id, COUNT(*) AS n, SUM(cierre IS NULL) AS abiertos,
                    SUM(cierre IS NULL AND TIMESTAMPDIFF(MINUTE, inicio, NOW(6)) >= ' . Soportes::ESTANCADO_MIN . ') AS estancados,
                    COALESCE(SUM(COALESCE(minutos, LEAST(TIMESTAMPDIFF(MINUTE, inicio, NOW(6)), ' . Soportes::MINUTOS_POR_DEFECTO_MAX . '))), 0) AS minutos
             FROM soportes WHERE inicio >= ? OR cierre IS NULL GROUP BY usuario_id', [date('Y-m-01 00:00:00')]) as $a) {
            $soportesDe[(int) $a['usuario_id']] = $a;
        }
        $nombres = [];
        foreach ($personas as $f) $nombres[(int) $f['id']] = true;
        $faltan = array_diff(array_keys($fasesDe + $soportesDe), array_keys($nombres));
        if ($faltan) {
            foreach (Db::todas('SELECT id, nombre FROM usuarios WHERE activo = 1 AND id IN (' . Db::marcas($faltan) . ')', array_values($faltan)) as $x) {
                $personas[] = ['id' => $x['id'], 'nombre' => $x['nombre'], 'asignados' => 0, 'en_desarrollo' => 0, 'en_calidad' => 0, 'vencidos' => 0, 'proximo_fin' => null];
            }
        }
        $carga = [];
        $minutosSoporte = 0;
        $soportesMes = 0;
        foreach ($personas as $f) {
            $uid = (int) $f['id'];
            $asig = (int) $f['asignados'];
            $dev = (int) $f['en_desarrollo'];
            $fa = $fasesDe[$uid] ?? null;
            $so = $soportesDe[$uid] ?? null;
            $activosPersona = $asig + $dev + ($fa ? (int) $fa['n'] : 0);
            $proximo = $f['proximo_fin'];
            if ($fa && $fa['proximo'] !== null && ($proximo === null || $fa['proximo'] < $proximo)) $proximo = $fa['proximo'];
            $carga[] = [
                'usuarioId' => $uid, 'nombre' => $f['nombre'],
                'asignados' => $asig, 'enDesarrollo' => $dev, 'enCalidad' => (int) $f['en_calidad'],
                'fasesActivas' => $fa ? (int) $fa['n'] : 0, 'activos' => $activosPersona,
                'vencidos' => (int) $f['vencidos'] + ($fa ? (int) $fa['vencidas'] : 0), 'proximoFin' => $proximo,
                'soportesMes' => $so ? (int) $so['n'] : 0, 'soporteEnCurso' => $so ? (int) $so['abiertos'] : 0, 'soportesEstancados' => $so ? (int) $so['estancados'] : 0, 'minutosSoporteMes' => $so ? (int) $so['minutos'] : 0,
                'nivel' => self::nivel($activosPersona),
            ];
            if ($so) { $soportesMes += (int) $so['n']; $minutosSoporte += (int) $so['minutos']; }
        }
        usort($carga, function ($a, $b) {
            return $b['activos'] <=> $a['activos'] ?: strcmp($a['nombre'], $b['nombre']);
        });

        // ---- tiempo de entrega: de la fecha de registro a la confirmación, de lo terminado en los últimos 90 días
        $entrega = Db::una(
            'SELECT COUNT(*) AS n, AVG(DATEDIFF(terminado_en, creado_en)) AS dias FROM requerimientos
             WHERE eliminado_en IS NULL AND terminado_en IS NOT NULL AND terminado_en >= ?',
            [date('Y-m-d H:i:s', strtotime('-90 days'))]
        );
        $terminadosMes = (int) Db::valor(
            'SELECT COUNT(*) FROM requerimientos WHERE eliminado_en IS NULL AND terminado_en >= ?', [date('Y-m-01 00:00:00')]
        );

        $estancados = array_map(function ($s) {
            return ['id' => (int) $s['id'], 'usuarioId' => (int) $s['usuario_id'], 'usuario' => $s['nombre'], 'titulo' => $s['titulo'],
                'minutos' => (int) $s['minutos'], 'critico' => (int) $s['minutos'] >= Soportes::CRITICO_MIN];
        }, Db::todas(
            'SELECT s.id, s.usuario_id, s.titulo, u.nombre, TIMESTAMPDIFF(MINUTE, s.inicio, NOW(6)) AS minutos
             FROM soportes s JOIN usuarios u ON u.id = s.usuario_id
             WHERE s.cierre IS NULL AND s.inicio <= NOW(6) - INTERVAL ' . Soportes::ESTANCADO_MIN . ' MINUTE ORDER BY s.inicio ASC LIMIT 20'
        ));
        $saturados = array_values(array_filter($carga, function ($c) { return $c['nivel'] === 'SATURADO'; }));
        Http::json([
            'generadoEn' => gmdate('Y-m-d\TH:i:s\Z'),
            'limiteCarga' => self::LIMITE_CARGA,
            'totales' => [
                'activos' => $activos, 'terminados' => $terminados, 'sinAsignar' => $sinAsignar,
                'vencidos' => $totalVencidos, 'porVencer' => count($porVencer), 'terminadosMes' => $terminadosMes,
                'tiempoMedioEntregaDias' => ($entrega && (int) $entrega['n'] > 0) ? round((float) $entrega['dias'], 1) : null,
                'terminadosEnMuestra' => $entrega ? (int) $entrega['n'] : 0,
                'libres' => count(array_filter($carga, function ($c) { return $c['nivel'] === 'LIBRE'; })),
                'saturados' => count($saturados),
                'soportesMes' => $soportesMes, 'minutosSoporteMes' => $minutosSoporte, 'soportesEstancados' => count($estancados),
            ],
            'porEstado' => $porEstado,
            'carga' => $carga,
            'cuellosDeBotella' => ['personasSaturadas' => $saturados, 'sinMovimiento' => $sinMovimiento, 'diasSinMovimiento' => self::DIAS_SIN_MOVIMIENTO, 'soportesEstancados' => $estancados],
            'vencidos' => array_slice($vencidos, 0, self::LIMITE_LISTAS),
            'porVencer' => array_slice($porVencer, 0, self::LIMITE_LISTAS),
        ]);
    }

    public static function nivel($activos)
    {
        if ($activos <= 0) return 'LIBRE';
        return $activos > self::LIMITE_CARGA ? 'SATURADO' : 'NORMAL';
    }
}
