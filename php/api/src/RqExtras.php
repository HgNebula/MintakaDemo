<?php

/** Comentarios y checklist de un RQ. */
class RqExtras
{
    // ---------------------------------------------------------------- comentarios

    private static function dtoComentario(array $c, $nombre)
    {
        return ['id' => (int) $c['id'], 'usuarioId' => (int) $c['usuario_id'], 'usuario' => $nombre, 'texto' => $c['texto'], 'creadoEn' => Util::iso($c['creado_en'])];
    }

    public static function comentarios($p, $u)
    {
        $rqId = (int) $p['rqId'];
        Rqs::cargar($rqId);
        $filas = Db::todas(
            'SELECT c.*, u.nombre AS autor FROM rq_comentarios c LEFT JOIN usuarios u ON u.id = c.usuario_id WHERE c.rq_id = ? AND c.eliminado_en IS NULL ORDER BY c.creado_en ASC, c.id ASC',
            [$rqId]
        );
        Http::json(array_map(function ($c) { return self::dtoComentario($c, $c['autor'] ?? '?'); }, $filas));
    }

    public static function comentar($p, $u)
    {
        $rqId = (int) $p['rqId'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('texto', true, 2000)->ok();
        $dto = Db::transaccion(function () use ($rqId, $b, $u) {
            $rq = Rqs::cargar($rqId);
            $id = Db::insertar('INSERT INTO rq_comentarios (rq_id, usuario_id, texto) VALUES (?, ?, ?)', [$rqId, $u['id'], trim($b->texto)]);
            Notificador::cambio($rq, 'COMENTARIO', $u['nombre'] . ' comentó en ' . $rq['codigo'], $u, true);
            return self::dtoComentario(Db::una('SELECT * FROM rq_comentarios WHERE id = ?', [$id]), $u['nombre']);
        });
        Http::json($dto, 201);
    }

    public static function borrarComentario($p, $u)
    {
        $id = (int) $p['id'];
        $c = Db::una('SELECT * FROM rq_comentarios WHERE id = ? AND eliminado_en IS NULL', [$id]);
        if (!$c) throw NegocioException::noEncontrado('Comentario', $id);
        if (!Auth::esAdmin($u) && (int) $c['usuario_id'] !== (int) $u['id']) {
            throw NegocioException::prohibido('Solo el autor o un administrador puede borrar el comentario');
        }
        Db::ejecutar('UPDATE rq_comentarios SET eliminado_en = NOW(6) WHERE id = ?', [$id]);
        Http::sinContenido();
    }

    // ------------------------------------------------------------------ checklist

    private static function dtoItem(array $i)
    {
        return ['id' => (int) $i['id'], 'texto' => $i['texto'], 'hecho' => Util::bool($i['hecho']), 'orden' => (int) $i['orden'],
            'responsableId' => isset($i['responsable_id']) ? (int) $i['responsable_id'] : null]; // la columna existe tras la migración V13
    }

    public static function checklist($p, $u)
    {
        $rqId = (int) $p['rqId'];
        Rqs::cargar($rqId);
        Http::json(array_map([self::class, 'dtoItem'], Db::todas('SELECT * FROM rq_checklist WHERE rq_id = ? ORDER BY orden ASC, id ASC', [$rqId])));
    }

    public static function agregarItem($p, $u)
    {
        $rqId = (int) $p['rqId'];
        Permisos::exigirAtender(Rqs::cargar($rqId), $u);
        $b = Http::cuerpo();
        (new Validar($b))->texto('texto', true, 2000)->ok();
        $texto = trim($b->texto);
        if (mb_strlen($texto) > 255) throw NegocioException::invalido('TEXTO_LARGO', 'El texto del ítem no puede superar 255 caracteres');
        $orden = (int) Db::valor('SELECT COALESCE(MAX(orden), 0) FROM rq_checklist WHERE rq_id = ?', [$rqId]) + 1;
        $id = Db::insertar('INSERT INTO rq_checklist (rq_id, texto, orden) VALUES (?, ?, ?)', [$rqId, $texto, $orden]);
        if (isset($b->responsableId) && $b->responsableId !== null) self::asignar($id, $rqId, $b->responsableId, $u);
        Http::json(self::dtoItem(Db::una('SELECT * FROM rq_checklist WHERE id = ?', [$id])), 201);
    }

    /** Marcar/desmarcar lo puede hacer cualquier rol (QA valida); cambiar el texto, solo quien edita. */
    public static function actualizarItem($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('texto', false, 255)->ok();
        $dto = Db::transaccion(function () use ($id, $b, $u) {
            $item = Db::una('SELECT * FROM rq_checklist WHERE id = ? FOR UPDATE', [$id]);
            if (!$item) throw NegocioException::noEncontrado('Ítem', $id);
            $hecho = array_key_exists('hecho', (array) $b) && $b->hecho !== null ? (bool) $b->hecho : null;
            $cambiaHecho = $hecho !== null && $hecho !== Util::bool($item['hecho']);
            $texto = $item['texto'];
            Permisos::exigirAtender(Rqs::cargar((int) $item['rq_id']), $u);
            if (isset($b->texto)) {
                if (trim($b->texto) === '') throw NegocioException::invalido('TEXTO_REQUERIDO', 'El texto del ítem es obligatorio');
                $texto = trim($b->texto);
            }
            $completadoPor = $item['completado_por'];
            if ($cambiaHecho) $completadoPor = $hecho ? $u['id'] : null;
            // asignar el punto a una persona (null = sin asignar)
            if (array_key_exists('responsableId', (array) $b)) self::asignar($id, (int) $item['rq_id'], $b->responsableId, $u);
            Db::ejecutar('UPDATE rq_checklist SET texto = ?, hecho = ?, completado_por = ? WHERE id = ?',
                [$texto, $cambiaHecho ? ($hecho ? 1 : 0) : (int) $item['hecho'], $completadoPor, $id]);
            if ($cambiaHecho) { // solo refresco en vivo (sin notificación): es un cambio menor y frecuente
                $rq = Rqs::activo((int) $item['rq_id']);
                if ($rq) Notificador::cambio($rq, 'CHECKLIST', $u['nombre'] . ' actualizó el checklist de ' . $rq['codigo'], $u, false);
            }
            return self::dtoItem(Db::una('SELECT * FROM rq_checklist WHERE id = ?', [$id]));
        });
        Http::json($dto);
    }

    /**
     * Asigna un punto del checklist a una persona: cualquier desarrollador activo (también el coordinador o el administrador), no solo los
     * responsables del RQ. Así un RQ largo se reparte entre varias personas.
     * La persona recibe un aviso en la campana (salvo que se lo asigne ella misma).
     */
    private static function asignar($itemId, $rqId, $responsableId, array $u)
    {
        if ($responsableId !== null && !is_int($responsableId) && !(is_string($responsableId) && ctype_digit($responsableId))) {
            throw NegocioException::validacion(['responsableId' => 'valor no válido']);
        }
        $nuevo = $responsableId === null ? null : (int) $responsableId;
        if ($nuevo !== null && !Db::una(
            "SELECT 1 FROM usuarios u JOIN usuario_roles ur ON ur.usuario_id = u.id JOIN roles r ON r.id = ur.rol_id
             WHERE u.id = ? AND u.activo = 1 AND r.codigo IN ('DESARROLLADOR', 'COORDINADOR', 'ADMIN') LIMIT 1", [$nuevo])) {
            throw NegocioException::invalido('RESPONSABLE_INVALIDO', 'Solo se puede asignar a un desarrollador (o al coordinador o administrador) activo');
        }
        try {
            $antes = Db::valor('SELECT responsable_id FROM rq_checklist WHERE id = ?', [$itemId]);
            if ($antes !== null && (int) $antes === $nuevo) return;
            if ($antes === null && $nuevo === null) return;
            Db::ejecutar('UPDATE rq_checklist SET responsable_id = ? WHERE id = ?', [$nuevo, $itemId]);
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1054) throw new NegocioException(503, 'MIGRACION_PENDIENTE', 'Falta ejecutar la migración V13 (puntos del checklist con responsable) en la base de datos.');
            throw $e;
        }
        if ($nuevo !== null && $nuevo !== (int) $u['id']) {
            $rq = Rqs::activo($rqId);
            if ($rq) {
                $texto = Db::valor('SELECT texto FROM rq_checklist WHERE id = ?', [$itemId]);
                Notificador::avisar($rq, 'CHECKLIST_ASIGNADO', $u['nombre'] . ' te asignó un punto de ' . $rq['codigo'] . ': «' . Util::recortar((string) $texto, 120) . '»', $u, [$nuevo]);
            }
        }
    }

    public static function borrarItem($p, $u)
    {
        $id = (int) $p['id'];
        $item = Db::una('SELECT rq_id FROM rq_checklist WHERE id = ?', [$id]);
        if (!$item) throw NegocioException::noEncontrado('Ítem', $id);
        Permisos::exigirAtender(Rqs::cargar((int) $item['rq_id']), $u);
        Db::ejecutar('DELETE FROM rq_checklist WHERE id = ?', [$id]);
        Http::sinContenido();
    }
}
