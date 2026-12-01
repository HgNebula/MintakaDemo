<?php

/**
 * Fases de un RQ: partes ligeras con su propio responsable, fechas y estado (p. ej. «Móvil» y «Web» de una cuenta nueva).
 * Quien atiende el RQ (o el coordinador) PROPONE fases; solo el coordinador/administrador las ASIGNA (responsable + inicio + fin).
 * Una fase sin responsable genera un aviso persistente al coordinador y queda en su bandeja «Por atender» hasta que la asigne.
 * Estados: PENDIENTE (sin responsable) → ASIGNADO → EN_DESARROLLO → FINALIZADO. El RQ padre NO cambia solo de estado:
 * cuando todas las fases se finalizan se avisa al coordinador para que se entregue/confirme el RQ.
 */
class Fases
{
    const ESTADOS = ['PENDIENTE', 'ASIGNADO', 'EN_DESARROLLO', 'FINALIZADO'];

    const SELECT = 'SELECT f.*, r.codigo AS rq_codigo, r.titulo AS rq_titulo, h.nombre AS herramienta_nombre, u.nombre AS responsable_nombre,
            cl.id AS cliente_id, cl.nombre AS cliente_nombre
        FROM rq_fases f JOIN requerimientos r ON r.id = f.rq_id AND r.eliminado_en IS NULL
        LEFT JOIN herramientas h ON h.id = f.herramienta_id LEFT JOIN usuarios u ON u.id = f.responsable_id LEFT JOIN clientes cl ON cl.id = r.cliente_id';

    public static function dto(array $f)
    {
        return [
            'id' => (int) $f['id'],
            'rqId' => (int) $f['rq_id'],
            'rqCodigo' => $f['rq_codigo'],
            'rqTitulo' => $f['rq_titulo'],
            'cliente' => $f['cliente_id'] === null ? null : ['id' => (int) $f['cliente_id'], 'nombre' => $f['cliente_nombre']],
            'numero' => (int) $f['numero'],
            'codigo' => $f['rq_codigo'] . '-F' . (int) $f['numero'],
            'titulo' => $f['titulo'],
            'herramienta' => $f['herramienta_id'] === null ? null : ['id' => (int) $f['herramienta_id'], 'nombre' => $f['herramienta_nombre']],
            'responsable' => $f['responsable_id'] === null ? null : ['usuarioId' => (int) $f['responsable_id'], 'nombre' => $f['responsable_nombre']],
            'fechaInicio' => $f['fecha_inicio'],
            'fechaFin' => $f['fecha_fin'],
            'estado' => $f['estado'],
            'creadoPorId' => (int) $f['creado_por'],
            'creadoEn' => Util::iso($f['creado_en']),
            'terminadoEn' => Util::iso($f['terminado_en']),
        ];
    }

    private static function cargar($rqId, $faseId)
    {
        $f = Db::una(self::SELECT . ' WHERE f.id = ? AND f.rq_id = ?', [$faseId, $rqId]);
        if (!$f) throw NegocioException::noEncontrado('Fase', $faseId);
        return $f;
    }

    private static function gestores()
    {
        return array_values(array_unique(array_merge(Usuarios::idsPorRol('COORDINADOR'), Usuarios::idsPorRol('ADMIN'))));
    }

    /** GET /api/rqs/{rqId}/fases */
    public static function listar($p, $u)
    {
        $rq = Rqs::cargar((int) $p['rqId']);
        $filas = Db::todas(self::SELECT . ' WHERE f.rq_id = ? ORDER BY f.numero', [$rq['id']]);
        Http::json(array_map([self::class, 'dto'], $filas));
    }

    /** GET /api/fases?responsableId=&incluirFinalizadas=: las fases de una persona (cada quien ve las suyas; el coordinador, las de cualquiera). */
    public static function deUsuario($p, $u)
    {
        $quien = Permisos::gestor($u) && Http::consulta('responsableId') !== null ? (int) Http::consulta('responsableId') : (int) $u['id'];
        $params = [$quien];
        $estados = "f.estado IN ('ASIGNADO', 'EN_DESARROLLO')";
        if (Http::consultaBool('incluirFinalizadas', true)) {
            $estados = "($estados OR (f.estado = 'FINALIZADO' AND f.terminado_en >= ?))";
            $params[] = date('Y-m-d H:i:s', strtotime('-30 days'));
        }
        $filas = Db::todas(self::SELECT . " WHERE f.responsable_id = ? AND $estados ORDER BY f.fecha_fin IS NULL, f.fecha_fin, f.id LIMIT 200", $params);
        Http::json(array_map([self::class, 'dto'], $filas));
    }

    /** POST /api/rqs/{rqId}/fases {titulo, herramientaId?, responsableId?, fechaInicio?, fechaFin?} (responsable y fechas solo si quien lo crea es coordinador/admin). */
    public static function crear($p, $u)
    {
        $rqId = (int) $p['rqId'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('titulo', true, 255)->ok();
        $rq = Rqs::cargar($rqId);
        if (!Permisos::gestor($u) && !Permisos::puedeAtender($rq, $u)) {
            throw NegocioException::prohibido('Solo el coordinador o quien atiende este RQ puede dividirlo en fases');
        }
        if (Util::bool($rq['e_es_final'])) throw NegocioException::invalido('RQ_CERRADO', 'Un RQ terminado no se divide en fases');
        $herramientaId = self::herramienta($b->herramientaId ?? null);
        $gestor = Permisos::gestor($u);
        $responsableId = $gestor && !empty($b->responsableId) ? (int) $b->responsableId : null;
        $inicio = $gestor ? Util::fecha($b->fechaInicio ?? null, 'fechaInicio') : null;
        $fin = $gestor ? Util::fecha($b->fechaFin ?? null, 'fechaFin') : null;
        if ($responsableId !== null) self::validarAsignacion($responsableId, $inicio, $fin);

        $id = Db::transaccion(function () use ($rqId, $b, $u, $herramientaId, $responsableId, $inicio, $fin) {
            $rq = Rqs::cargarParaEscribir($rqId); // serializa la numeración de fases del RQ
            $numero = 1 + (int) Db::valor('SELECT COALESCE(MAX(numero), 0) FROM rq_fases WHERE rq_id = ?', [$rqId]);
            $titulo = trim($b->titulo);
            $id = Db::insertar(
                'INSERT INTO rq_fases (rq_id, numero, titulo, herramienta_id, responsable_id, fecha_inicio, fecha_fin, estado, creado_por) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$rqId, $numero, $titulo, $herramientaId, $responsableId, $inicio, $fin, $responsableId === null ? 'PENDIENTE' : 'ASIGNADO', $u['id']]
            );
            $codigo = $rq['codigo'] . '-F' . $numero;
            if ($responsableId === null) {
                // el aviso que el coordinador no puede pasar por alto: notificación persistente + bandeja «Por atender»
                Notificador::avisar($rq, 'FASE_NUEVA', $u['nombre'] . ' dividió ' . $rq['codigo'] . ': nueva fase ' . $codigo . ' «' . $titulo . '» — falta asignarla', $u, self::gestores());
            } else {
                self::avisarAsignacion($rq, $codigo, $titulo, $responsableId, $inicio, $fin, $u);
            }
            return $id;
        });
        Http::json(self::dto(self::cargar($rqId, $id)), 201);
    }

    /** PUT /api/rqs/{rqId}/fases/{faseId} {titulo, herramientaId}: datos de la fase (no su responsable ni fechas). */
    public static function actualizar($p, $u)
    {
        $rqId = (int) $p['rqId'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('titulo', true, 255)->ok();
        $rq = Rqs::cargar($rqId);
        if (!Permisos::gestor($u) && !Permisos::puedeAtender($rq, $u)) throw NegocioException::prohibido('No puedes modificar las fases de este RQ');
        $f = self::cargar($rqId, (int) $p['faseId']);
        Db::ejecutar('UPDATE rq_fases SET titulo = ?, herramienta_id = ? WHERE id = ?', [trim($b->titulo), self::herramienta($b->herramientaId ?? null), $f['id']]);
        Http::json(self::dto(self::cargar($rqId, (int) $f['id'])));
    }

    /** PUT /api/rqs/{rqId}/fases/{faseId}/asignacion {responsableId|null, fechaInicio, fechaFin}: solo coordinador/administrador (la ruta lo exige). */
    public static function asignar($p, $u)
    {
        $rqId = (int) $p['rqId'];
        $b = Http::cuerpo();
        $responsableId = empty($b->responsableId) ? null : (int) $b->responsableId;
        $inicio = Util::fecha($b->fechaInicio ?? null, 'fechaInicio');
        $fin = Util::fecha($b->fechaFin ?? null, 'fechaFin');
        if ($responsableId !== null) self::validarAsignacion($responsableId, $inicio, $fin);
        Db::transaccion(function () use ($rqId, $p, $u, $responsableId, $inicio, $fin) {
            $rq = Rqs::cargarParaEscribir($rqId);
            $f = self::cargar($rqId, (int) $p['faseId']);
            if ($f['estado'] === 'FINALIZADO') throw NegocioException::invalido('FASE_FINALIZADA', 'Una fase finalizada no se reasigna: reábrela primero');
            $codigo = $rq['codigo'] . '-F' . (int) $f['numero'];
            if ($responsableId === null) {
                Db::ejecutar("UPDATE rq_fases SET responsable_id = NULL, estado = 'PENDIENTE' WHERE id = ?", [$f['id']]);
                Notificador::cambio($rq, 'FASE_ESTADO', "$codigo quedó sin responsable (" . $u['nombre'] . ')', $u, false);
                return;
            }
            $estado = $f['estado'] === 'PENDIENTE' ? 'ASIGNADO' : $f['estado'];
            Db::ejecutar('UPDATE rq_fases SET responsable_id = ?, fecha_inicio = ?, fecha_fin = ?, estado = ? WHERE id = ?', [$responsableId, $inicio, $fin, $estado, $f['id']]);
            if ((int) $f['responsable_id'] !== $responsableId) self::avisarAsignacion($rq, $codigo, $f['titulo'], $responsableId, $inicio, $fin, $u);
            else Notificador::cambio($rq, 'FASE_ESTADO', "$codigo: nuevas fechas " . Util::fechaCorta($inicio) . ' al ' . Util::fechaCorta($fin), $u, false);
        });
        Http::json(self::dto(self::cargar($rqId, (int) $p['faseId'])));
    }

    /** POST /api/rqs/{rqId}/fases/{faseId}/estado {estado}: lo mueve su responsable o el coordinador/administrador. */
    public static function estado($p, $u)
    {
        $rqId = (int) $p['rqId'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('estado', true, 20)->ok();
        $destino = $b->estado;
        if (!in_array($destino, self::ESTADOS, true)) throw NegocioException::invalido('ESTADO_INVALIDO', 'Estado de fase desconocido');
        Db::transaccion(function () use ($rqId, $p, $u, $destino) {
            $rq = Rqs::cargarParaEscribir($rqId);
            $f = self::cargar($rqId, (int) $p['faseId']);
            $gestor = Permisos::gestor($u);
            if (!$gestor && (int) $f['responsable_id'] !== (int) $u['id']) throw NegocioException::prohibido('Esta fase no está asignada a ti');
            $origen = $f['estado'];
            if ($origen === $destino) throw NegocioException::invalido('MISMO_ESTADO', 'La fase ya está en ese estado');
            if ($origen === 'PENDIENTE') throw NegocioException::invalido('FASE_SIN_RESPONSABLE', 'Primero hay que asignar la fase (responsable, inicio y fin)');
            $permitidas = ['ASIGNADO>EN_DESARROLLO' => false, 'EN_DESARROLLO>ASIGNADO' => false, 'EN_DESARROLLO>FINALIZADO' => false, 'FINALIZADO>EN_DESARROLLO' => true];
            $clave = "$origen>$destino";
            if (!array_key_exists($clave, $permitidas)) throw NegocioException::invalido('TRANSICION_NO_PERMITIDA', 'Esa transición de fase no está permitida');
            if ($permitidas[$clave] && !$gestor) throw NegocioException::prohibido('Solo el coordinador reabre una fase finalizada');
            Db::ejecutar('UPDATE rq_fases SET estado = ?, terminado_en = ' . ($destino === 'FINALIZADO' ? 'NOW(6)' : 'NULL') . ' WHERE id = ?', [$destino, $f['id']]);
            $codigo = $rq['codigo'] . '-F' . (int) $f['numero'];
            Notificador::cambio($rq, 'FASE_ESTADO', $u['nombre'] . " movió $codigo a " . self::nombre($destino), $u, false);
            if ($destino === 'FINALIZADO' && (int) Db::valor("SELECT COUNT(*) FROM rq_fases WHERE rq_id = ? AND estado <> 'FINALIZADO'", [$rq['id']]) === 0) {
                $destinatarios = array_merge(self::gestores(), array_map('intval', array_column(Db::todas('SELECT usuario_id FROM rq_responsables WHERE rq_id = ?', [$rq['id']]), 'usuario_id')));
                Notificador::avisar($rq, 'FASES_COMPLETAS', 'Todas las fases de ' . $rq['codigo'] . ' están finalizadas: falta entregarlo a Calidad y confirmarlo', $u, $destinatarios);
            }
        });
        Http::json(self::dto(self::cargar($rqId, (int) $p['faseId'])));
    }

    /** DELETE /api/rqs/{rqId}/fases/{faseId}: el coordinador siempre; quien la propuso o atiende el RQ, mientras siga sin asignar. */
    public static function eliminar($p, $u)
    {
        $rqId = (int) $p['rqId'];
        $rq = Rqs::cargar($rqId);
        $f = self::cargar($rqId, (int) $p['faseId']);
        $puede = Permisos::gestor($u) || ($f['estado'] === 'PENDIENTE' && ((int) $f['creado_por'] === (int) $u['id'] || Permisos::puedeAtender($rq, $u)));
        if (!$puede) throw NegocioException::prohibido('Solo el coordinador elimina una fase ya asignada');
        Db::transaccion(function () use ($rq, $f, $u) {
            Db::ejecutar('DELETE FROM rq_fases WHERE id = ?', [$f['id']]);
            Notificador::cambio($rq, 'FASE_ESTADO', $u['nombre'] . ' eliminó la fase ' . $rq['codigo'] . '-F' . (int) $f['numero'] . ' «' . $f['titulo'] . '»', $u, false);
        });
        Http::sinContenido();
    }

    // ----------------------------------------------------------------- auxiliares

    public static function nombre($estado)
    {
        return ['PENDIENTE' => 'Pendiente', 'ASIGNADO' => 'Asignado', 'EN_DESARROLLO' => 'En desarrollo', 'FINALIZADO' => 'Finalizado'][$estado] ?? $estado;
    }

    private static function herramienta($id)
    {
        if ($id === null || $id === '' || $id === 0) return null;
        if (!is_int($id) && !(is_string($id) && ctype_digit($id))) throw NegocioException::validacion(['herramientaId' => 'valor no válido']);
        if (!Db::una('SELECT 1 FROM herramientas WHERE id = ?', [(int) $id])) throw NegocioException::invalido('HERRAMIENTA_INVALIDA', 'La herramienta no existe');
        return (int) $id;
    }

    private static function validarAsignacion($responsableId, $inicio, $fin)
    {
        if ($inicio === null || $fin === null) throw NegocioException::invalido('FECHAS_REQUERIDAS', 'Para asignar una fase hay que indicar la fecha de inicio y la de fin');
        if ($fin < $inicio) throw NegocioException::invalido('FECHAS_INVALIDAS', 'La fecha fin no puede ser anterior a la fecha de inicio');
        $e = Db::una('SELECT activo FROM usuarios WHERE id = ?', [$responsableId]);
        if (!$e) throw NegocioException::invalido('RESPONSABLE_INVALIDO', 'El responsable no existe');
        if (!Util::bool($e['activo'])) throw NegocioException::invalido('RESPONSABLE_INACTIVO', 'No se puede asignar un usuario desactivado');
    }

    private static function avisarAsignacion(array $rq, $codigo, $titulo, $responsableId, $inicio, $fin, array $actor)
    {
        Notificador::avisar($rq, 'FASE_ASIGNADA', $actor['nombre'] . " te asignó la fase $codigo «$titulo» (" . Util::fechaCorta($inicio) . ' al ' . Util::fechaCorta($fin) . ')', $actor, [$responsableId]);
    }
}
