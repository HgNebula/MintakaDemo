<?php

/** Páginas de documentación estilo Notion: notas de un RQ, privadas (solo su dueño) o compartidas con todo el equipo. */
class Paginas
{
    const LARGO_EXTRACTO = 240;
    private static $AMBITOS = ['RQ', 'PRIVADA', 'COMPARTIDA'];

    // ------------------------------------------------------------------ lectura

    /** ?ambito=RQ&rqId=… | ?ambito=PRIVADA | ?ambito=COMPARTIDA | ?q=texto (busca en todo lo visible) */
    public static function listar($p, $u)
    {
        $ambito = Http::consulta('ambito');
        $rqId = Http::consulta('rqId');
        $q = Http::consulta('q');
        if ($q !== null && trim($q) !== '') {
            $like = Util::like($q);
            $filas = Db::todas(
                "SELECT * FROM paginas p WHERE p.eliminado_en IS NULL
                   AND (LOWER(p.titulo) LIKE ? " . Rqs::ESC . " OR LOWER(COALESCE(p.resumen_texto, '')) LIKE ? " . Rqs::ESC . ")
                   AND (p.ambito = 'COMPARTIDA'
                        OR (p.ambito = 'PRIVADA' AND p.propietario_id = ?)
                        OR (p.ambito = 'RQ' AND p.rq_id IN (SELECT r.id FROM requerimientos r WHERE r.eliminado_en IS NULL)))
                 ORDER BY p.actualizado_en DESC LIMIT 100",
                [$like, $like, $u['id']]
            );
        } elseif ($ambito === 'RQ') {
            if ($rqId === null || !ctype_digit($rqId)) {
                $filas = Db::todas(
                    "SELECT * FROM paginas p WHERE p.eliminado_en IS NULL AND p.ambito = 'RQ'
                       AND p.rq_id IN (SELECT r.id FROM requerimientos r WHERE r.eliminado_en IS NULL)
                     ORDER BY p.actualizado_en DESC LIMIT 100"
                ); // todas las notas de RQs (más recientes)
            } else {
                Rqs::cargar((int) $rqId);
                $filas = Db::todas('SELECT * FROM paginas WHERE rq_id = ? AND eliminado_en IS NULL ORDER BY actualizado_en DESC', [(int) $rqId]);
            }
        } elseif ($ambito === 'PRIVADA') {
            $filas = Db::todas("SELECT * FROM paginas WHERE ambito = 'PRIVADA' AND propietario_id = ? AND eliminado_en IS NULL ORDER BY actualizado_en DESC", [$u['id']]);
        } elseif ($ambito === 'COMPARTIDA') {
            $filas = Db::todas("SELECT * FROM paginas WHERE ambito = 'COMPARTIDA' AND eliminado_en IS NULL ORDER BY actualizado_en DESC");
        } else {
            throw NegocioException::invalido('AMBITO_REQUERIDO', 'Indica el ámbito o un texto de búsqueda');
        }
        Http::json(self::resumenes($filas));
    }

    public static function detalle($p, $u)
    {
        $pag = self::visible((int) $p['id'], $u);
        Http::json(self::armarDetalle($pag, self::puedeEditar($pag, $u)));
    }

    // ---------------------------------------------------------------- escritura

    public static function crear($p, $u)
    {
        $b = Http::cuerpo();
        $ambito = $b->ambito ?? null;
        if (!is_string($ambito) || !in_array($ambito, self::$AMBITOS, true)) throw NegocioException::invalido('AMBITO_REQUERIDO', 'Indica el ámbito de la página');
        $rqId = isset($b->rqId) ? (int) $b->rqId : null;
        $rq = null;
        if ($ambito === 'RQ') {
            if ($rqId === null) throw NegocioException::invalido('RQ_REQUERIDO', 'Una nota de RQ necesita el RQ');
            $rq = Rqs::cargar($rqId);
        } elseif ($rqId !== null) {
            throw NegocioException::invalido('RQ_NO_PERMITIDO', 'Solo las páginas de ámbito RQ se vinculan a un requerimiento');
        }
        $contenido = $b->contenido ?? null;
        $id = Db::transaccion(function () use ($b, $u, $ambito, $rqId, $rq, $contenido) {
            $titulo = self::tituloLimpio($b->titulo ?? null);
            $id = Db::insertar(
                'INSERT INTO paginas (rq_id, ambito, titulo, icono, contenido, resumen_texto, propietario_id, actualizado_por, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)',
                [$rqId, $ambito, $titulo, self::iconoLimpio($b->icono ?? null), self::json($contenido),
                    TextoPlano::extracto($contenido, self::LARGO_EXTRACTO), $u['id'], $u['id']]
            );
            if ($rq !== null) Notificador::cambio($rq, 'NOTA', $u['nombre'] . ' creó la nota «' . $titulo . '» en ' . $rq['codigo'], $u, false);
            return $id;
        });
        Http::json(self::armarDetalle(Db::una('SELECT * FROM paginas WHERE id = ?', [$id]), true), 201);
    }

    public static function actualizar($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        Db::transaccion(function () use ($id, $b, $u) {
            Db::una('SELECT id FROM paginas WHERE id = ? FOR UPDATE', [$id]);
            $pag = self::visible($id, $u);
            if (!self::puedeEditar($pag, $u)) throw NegocioException::prohibido('No puedes editar esta página');
            if (isset($b->version) && (int) $b->version !== (int) $pag['version']) {
                throw NegocioException::conflicto('CONFLICTO_VERSION', 'Alguien más modificó esta página. Recarga e inténtalo de nuevo.');
            }
            $titulo = isset($b->titulo) ? self::tituloLimpio($b->titulo) : $pag['titulo'];
            $icono = self::iconoLimpio($b->icono ?? null);
            $contenido = $pag['contenido'];
            $resumen = $pag['resumen_texto'];
            if (isset($b->contenido)) {
                $contenido = self::json($b->contenido);
                $resumen = TextoPlano::extracto($b->contenido, self::LARGO_EXTRACTO);
            }
            Db::ejecutar('UPDATE paginas SET titulo = ?, icono = ?, contenido = ?, resumen_texto = ?, actualizado_por = ?, version = version + 1, actualizado_en = NOW(6) WHERE id = ?',
                [$titulo, $icono, $contenido, $resumen, $u['id'], $id]);
        });
        Http::json(self::armarDetalle(Db::una('SELECT * FROM paginas WHERE id = ?', [$id]), true));
    }

    /** Borrado lógico. Autor o ADMIN (las privadas, solo su dueño). */
    public static function eliminar($p, $u)
    {
        $id = (int) $p['id'];
        Db::transaccion(function () use ($id, $u) {
            $pag = self::visible($id, $u);
            $esDueno = (int) $pag['propietario_id'] === (int) $u['id'];
            if (!$esDueno && !(Auth::esAdmin($u) && $pag['ambito'] !== 'PRIVADA')) {
                throw NegocioException::prohibido('Solo el autor o un administrador puede eliminar la página');
            }
            Db::ejecutar('UPDATE paginas SET eliminado_en = NOW(6) WHERE id = ?', [$id]);
            if ($pag['ambito'] === 'RQ') {
                $rq = Rqs::activo((int) $pag['rq_id']);
                if ($rq) Notificador::cambio($rq, 'NOTA', $u['nombre'] . ' eliminó la nota «' . $pag['titulo'] . '» de ' . $rq['codigo'], $u, false);
            }
        });
        Http::sinContenido();
    }

    // ------------------------------------------------------------------ helpers

    private static function json($contenido)
    {
        return $contenido === null ? null : json_encode($contenido, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    }

    /** Carga la página aplicando la visibilidad; si no la puede ver responde "no encontrada" (no revela que existe). */
    private static function visible($id, array $u)
    {
        $pag = Db::una('SELECT * FROM paginas WHERE id = ? AND eliminado_en IS NULL', [$id]);
        if (!$pag) throw NegocioException::noEncontrado('Página', $id);
        $ok = false;
        if ($pag['ambito'] === 'COMPARTIDA') $ok = true;
        elseif ($pag['ambito'] === 'PRIVADA') $ok = (int) $pag['propietario_id'] === (int) $u['id'];
        elseif ($pag['ambito'] === 'RQ') $ok = Rqs::activo((int) $pag['rq_id']) !== null;
        if (!$ok) throw NegocioException::noEncontrado('Página', $id);
        return $pag;
    }

    private static function puedeEditar(array $pag, array $u)
    {
        return $pag['ambito'] === 'PRIVADA' ? (int) $pag['propietario_id'] === (int) $u['id'] : count($u['roles']) > 0;
    }

    private static function tituloLimpio($t)
    {
        $limpio = $t === null ? '' : trim((string) $t);
        if ($limpio === '') return 'Sin título';
        return mb_strlen($limpio) > 200 ? mb_substr($limpio, 0, 200) : $limpio;
    }

    /** Icono Material ("mi:clave[:#color]") o, por compatibilidad con páginas antiguas, un emoji corto. Otra cosa se descarta. */
    private static function iconoLimpio($i)
    {
        if ($i === null || !is_string($i) || trim($i) === '') return null;
        $limpio = trim($i);
        if (preg_match('/^mi:[a-z0-9-]{1,30}(:#[0-9A-Fa-f]{6})?$/', $limpio)) return $limpio;
        $emoji = strpos($limpio, 'mi:') !== 0 && mb_strlen($limpio) <= 4;
        return $emoji ? $limpio : null;
    }

    private static function resumenes(array $filas)
    {
        if (!$filas) return [];
        $rqIds = array_values(array_unique(array_filter(array_map(function ($f) { return $f['rq_id'] === null ? null : (int) $f['rq_id']; }, $filas))));
        $codigos = [];
        if ($rqIds) foreach (Db::todas('SELECT id, codigo FROM requerimientos WHERE id IN (' . Db::marcas($rqIds) . ')', $rqIds) as $r) $codigos[(int) $r['id']] = $r['codigo'];
        $uids = array_values(array_unique(array_map('intval', array_column($filas, 'propietario_id'))));
        $autores = [];
        foreach (Db::todas('SELECT id, nombre FROM usuarios WHERE id IN (' . Db::marcas($uids) . ')', $uids) as $r) $autores[(int) $r['id']] = $r['nombre'];

        $res = [];
        foreach ($filas as $f) {
            $res[] = [
                'id' => (int) $f['id'], 'titulo' => $f['titulo'], 'icono' => $f['icono'], 'ambito' => $f['ambito'],
                'rqId' => $f['rq_id'] === null ? null : (int) $f['rq_id'],
                'rqCodigo' => $f['rq_id'] === null ? null : ($codigos[(int) $f['rq_id']] ?? null),
                'extracto' => $f['resumen_texto'],
                'autor' => $autores[(int) $f['propietario_id']] ?? '?', 'autorId' => (int) $f['propietario_id'],
                'actualizadoEn' => Util::iso($f['actualizado_en']),
            ];
        }
        return $res;
    }

    private static function armarDetalle(array $pag, $puedeEditar)
    {
        return [
            'pagina' => self::resumenes([$pag])[0],
            'contenido' => $pag['contenido'] !== null ? json_decode($pag['contenido']) : null,
            'version' => (int) $pag['version'],
            'puedeEditar' => (bool) $puedeEditar,
        ];
    }
}
