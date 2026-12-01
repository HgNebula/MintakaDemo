<?php

/** Eliminación de RQs: solicitud → aprobación del admin (con resumen de lo que se pierde) → papelera → restauración. */
class Eliminacion
{
    private static function recortar($s)
    {
        $t = Util::textoONulo($s);
        return $t === null ? null : mb_substr($t, 0, 500);
    }

    private static function rqCrudo($id)
    {
        $rq = Db::una('SELECT * FROM requerimientos WHERE id = ?', [$id]);
        if (!$rq) throw NegocioException::noEncontrado('Requerimiento', $id);
        return $rq;
    }

    /** Qué documentación y actividad tiene el RQ: lo que el admin debe ver antes de confirmar. */
    public static function impacto($p, $u)
    {
        $id = (int) $p['id'];
        $rq = Rqs::cargar($id);
        $extracto = Db::valor('SELECT resumen_texto FROM rq_contenidos WHERE rq_id = ?', [$id]);
        $notas = Db::todas('SELECT icono, titulo FROM paginas WHERE rq_id = ? AND eliminado_en IS NULL ORDER BY actualizado_en DESC', [$id]);
        $chk = Db::una('SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN hecho = 1 THEN 1 ELSE 0 END), 0) AS hechos FROM rq_checklist WHERE rq_id = ?', [$id]);
        Http::json([
            'rqId' => $id,
            'codigo' => $rq['codigo'],
            'titulo' => $rq['titulo'],
            'tieneEspecificacion' => $extracto !== null && trim($extracto) !== '',
            'extracto' => $extracto,
            'notas' => count($notas),
            'tituloNotas' => array_slice(array_map(function ($n) { return ($n['icono'] === null ? '' : $n['icono'] . ' ') . $n['titulo']; }, $notas), 0, 10),
            'adjuntos' => (int) Db::valor("SELECT COUNT(*) FROM adjuntos_rq WHERE rq_id = ? AND eliminado_en IS NULL AND tipo = 'ADJUNTO'", [$id]),
            'comentarios' => (int) Db::valor('SELECT COUNT(*) FROM rq_comentarios WHERE rq_id = ? AND eliminado_en IS NULL', [$id]),
            'checklistTotal' => (int) $chk['total'],
            'checklistHechos' => (int) $chk['hechos'],
            'responsables' => (int) Db::valor('SELECT COUNT(*) FROM rq_responsables WHERE rq_id = ?', [$id]),
            'solicitudPendiente' => Db::una("SELECT 1 FROM solicitudes_eliminacion WHERE rq_id = ? AND estado = 'PENDIENTE' LIMIT 1", [$id]) !== null,
        ]);
    }

    public static function solicitar($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('motivo', true, 500)->ok();
        if (Permisos::gestor($u)) throw NegocioException::invalido('ES_GESTOR', 'Como administrador o coordinador puedes eliminar el RQ directamente');
        $sid = Db::transaccion(function () use ($id, $b, $u) {
            $rq = Rqs::cargar($id);
            if (!Db::una('SELECT 1 FROM rq_responsables WHERE rq_id = ? AND usuario_id = ?', [$id, $u['id']])) {
                throw NegocioException::prohibido('Solo quien está asignado a este RQ puede solicitar su eliminación');
            }
            if (Db::una("SELECT 1 FROM solicitudes_eliminacion WHERE rq_id = ? AND estado = 'PENDIENTE' LIMIT 1", [$id])) {
                throw NegocioException::conflicto('SOLICITUD_PENDIENTE', 'Ya hay una solicitud de eliminación pendiente para este RQ');
            }
            $motivo = mb_substr(trim($b->motivo), 0, 500);
            $sid = Db::insertar('INSERT INTO solicitudes_eliminacion (rq_id, solicitante_id, motivo) VALUES (?, ?, ?)', [$id, $u['id'], $motivo]);
            Notificador::avisar($rq, 'SOLICITUD_ELIMINACION', $u['nombre'] . ' solicitó eliminar ' . $rq['codigo'] . ': ' . $motivo, $u, array_merge(Usuarios::idsPorRol('ADMIN'), Usuarios::idsPorRol('COORDINADOR')));
            return $sid;
        });
        Http::json(self::dtos([Db::una('SELECT * FROM solicitudes_eliminacion WHERE id = ?', [$sid])])[0], 201);
    }

    public static function listar($p, $u)
    {
        $estado = Http::consulta('estado', 'PENDIENTE');
        if ($estado === 'PENDIENTE') {
            $filas = Db::todas("SELECT * FROM solicitudes_eliminacion WHERE estado = 'PENDIENTE' ORDER BY creado_en DESC");
        } else {
            $filas = Db::todas("SELECT * FROM solicitudes_eliminacion WHERE estado <> 'PENDIENTE' ORDER BY resuelto_en DESC LIMIT 50");
        }
        Http::json(self::dtos($filas));
    }

    public static function aprobar($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('comentario', false, 500)->ok();
        Db::transaccion(function () use ($id, $b, $u) {
            $s = self::pendiente($id);
            $rq = self::rqCrudo((int) $s['rq_id']);
            Db::ejecutar("UPDATE solicitudes_eliminacion SET estado = 'APROBADA', resuelto_por = ?, resuelto_en = NOW(6), comentario_admin = ? WHERE id = ?",
                [$u['id'], self::recortar($b->comentario ?? null), $id]);
            if ($rq['eliminado_en'] === null) Rqs::eliminarEnTransaccion((int) $rq['id'], $u);
            Notificador::avisar($rq, 'SOLICITUD_RESUELTA', $u['nombre'] . ' aprobó tu solicitud: ' . $rq['codigo'] . ' fue eliminado', $u, [(int) $s['solicitante_id']]);
        });
        Http::json(self::dtos([Db::una('SELECT * FROM solicitudes_eliminacion WHERE id = ?', [$id])])[0]);
    }

    public static function rechazar($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('comentario', false, 500)->ok();
        Db::transaccion(function () use ($id, $b, $u) {
            $s = self::pendiente($id);
            $rq = self::rqCrudo((int) $s['rq_id']);
            $comentario = self::recortar($b->comentario ?? null);
            Db::ejecutar("UPDATE solicitudes_eliminacion SET estado = 'RECHAZADA', resuelto_por = ?, resuelto_en = NOW(6), comentario_admin = ? WHERE id = ?",
                [$u['id'], $comentario, $id]);
            $nota = $comentario === null ? '' : ' — «' . $comentario . '»';
            Notificador::avisar($rq, 'SOLICITUD_RESUELTA', $u['nombre'] . ' rechazó tu solicitud de eliminar ' . $rq['codigo'] . $nota, $u, [(int) $s['solicitante_id']]);
        });
        Http::json(self::dtos([Db::una('SELECT * FROM solicitudes_eliminacion WHERE id = ?', [$id])])[0]);
    }

    // ------------------------------------------------------------------ papelera

    public static function papelera($p, $u)
    {
        $filas = Db::todas('SELECT r.id, r.codigo, r.titulo, e.nombre AS estado, r.eliminado_en FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id WHERE r.eliminado_en IS NOT NULL ORDER BY r.eliminado_en DESC');
        Http::json(array_map(function ($r) {
            return ['id' => (int) $r['id'], 'codigo' => $r['codigo'], 'titulo' => $r['titulo'], 'estado' => $r['estado'], 'eliminadoEn' => Util::iso($r['eliminado_en'])];
        }, $filas));
    }

    public static function restaurar($p, $u)
    {
        $id = (int) $p['id'];
        Db::transaccion(function () use ($id, $u) {
            $rq = self::rqCrudo($id);
            if ($rq['eliminado_en'] === null) throw NegocioException::invalido('NO_ELIMINADO', 'El RQ no está en la papelera');
            Db::ejecutar('UPDATE requerimientos SET eliminado_en = NULL, version = version + 1 WHERE id = ?', [$id]);
            Notificador::cambio($rq, 'RQ_RESTAURADO', $u['nombre'] . ' restauró ' . $rq['codigo'] . ' desde la papelera', $u, true);
        });
        Http::sinContenido();
    }

    // ------------------------------------------------------------------ helpers

    private static function pendiente($id)
    {
        $s = Db::una('SELECT * FROM solicitudes_eliminacion WHERE id = ? FOR UPDATE', [$id]);
        if (!$s) throw NegocioException::noEncontrado('Solicitud', $id);
        if ($s['estado'] !== 'PENDIENTE') throw NegocioException::conflicto('YA_RESUELTA', 'La solicitud ya fue resuelta');
        return $s;
    }

    private static function dtos(array $lista)
    {
        if (!$lista) return [];
        $rqIds = array_values(array_unique(array_map('intval', array_column($lista, 'rq_id'))));
        $rqs = [];
        foreach (Db::todas('SELECT id, codigo, titulo FROM requerimientos WHERE id IN (' . Db::marcas($rqIds) . ')', $rqIds) as $r) $rqs[(int) $r['id']] = $r;
        $uids = [];
        foreach ($lista as $s) {
            $uids[(int) $s['solicitante_id']] = true;
            if ($s['resuelto_por'] !== null) $uids[(int) $s['resuelto_por']] = true;
        }
        $uids = array_keys($uids);
        $nombres = [];
        foreach (Db::todas('SELECT id, nombre FROM usuarios WHERE id IN (' . Db::marcas($uids) . ')', $uids) as $r) $nombres[(int) $r['id']] = $r['nombre'];

        return array_map(function ($s) use ($rqs, $nombres) {
            $r = $rqs[(int) $s['rq_id']] ?? null;
            return [
                'id' => (int) $s['id'], 'rqId' => (int) $s['rq_id'],
                'rqCodigo' => $r ? $r['codigo'] : '?', 'rqTitulo' => $r ? $r['titulo'] : '?',
                'solicitante' => $nombres[(int) $s['solicitante_id']] ?? '?', 'motivo' => $s['motivo'], 'estado' => $s['estado'],
                'resueltoPor' => $s['resuelto_por'] === null ? null : ($nombres[(int) $s['resuelto_por']] ?? null),
                'comentarioAdmin' => $s['comentario_admin'],
                'creadoEn' => Util::iso($s['creado_en']), 'resueltoEn' => Util::iso($s['resuelto_en']),
            ];
        }, $lista);
    }
}
