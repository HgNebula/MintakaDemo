<?php

/** Núcleo del producto: requerimientos (RQ). Lectura con filtros, escritura con bloqueo de fila, flujo de estados. */
class Rqs
{
    const CONTADOR = 'RQ';
    const MAX_TABLERO_POR_COLUMNA = 100;
    const MAX_CALENDARIO = 500;
    const MAX_SIN_FECHA = 100;
    const TAMANO_MAXIMO = 200;
    const LARGO_EXTRACTO = 240;
    const ESC = "ESCAPE '\\\\'"; // en SQL: ESCAPE '\\'

    private static $ORDENABLES = [
        'codigo' => 'r.codigo', 'titulo' => 'r.titulo', 'cliente' => 'c.nombre', 'estado' => 'e.orden',
        'fechaInicio' => 'r.fecha_inicio', 'fechaFin' => 'r.fecha_fin', 'creadoEn' => 'r.creado_en', 'actualizadoEn' => 'r.actualizado_en',
    ];

    const SELECT = 'SELECT r.id, r.codigo, r.titulo, r.cliente_id, c.nombre AS cliente_nombre, r.fecha_inicio, r.fecha_fin,
            r.estado_actual_id, e.id AS e_id, e.codigo AS e_codigo, e.nombre AS e_nombre, e.orden AS e_orden, e.color AS e_color,
            e.es_inicial AS e_es_inicial, e.es_final AS e_es_final,
            r.portada_url, r.portada_color, r.version, r.creado_en, r.actualizado_en, r.terminado_en, r.creado_por, r.eliminado_en
        FROM requerimientos r JOIN estados e ON e.id = r.estado_actual_id LEFT JOIN clientes c ON c.id = r.cliente_id';

    // ------------------------------------------------------------------ carga

    /** RQ no eliminado (con cliente y estado) o null. */
    public static function activo($id)
    {
        return Db::una(self::SELECT . ' WHERE r.id = ? AND r.eliminado_en IS NULL', [$id]);
    }

    public static function cargar($id)
    {
        $rq = self::activo($id);
        if (!$rq) throw NegocioException::noEncontrado('Requerimiento', $id);
        return $rq;
    }

    /**
     * Bloquea la fila (SELECT … FOR UPDATE) al empezar una modificación: dos cambios simultáneos al mismo RQ se atienden de
     * a uno y el segundo recibe un 409 por versión desfasada. Debe llamarse dentro de una transacción.
     */
    public static function cargarParaEscribir($id)
    {
        if (!Db::una('SELECT id FROM requerimientos WHERE id = ? AND eliminado_en IS NULL FOR UPDATE', [$id])) {
            throw NegocioException::noEncontrado('Requerimiento', $id);
        }
        return self::cargar($id);
    }

    // ------------------------------------------------------------- filtros

    private static function filtros(array $f, array &$params)
    {
        $w = ['r.eliminado_en IS NULL'];
        if (!empty($f['q'])) {
            $like = Util::like($f['q']);
            $w[] = '(LOWER(r.codigo) LIKE ? ' . self::ESC . ' OR LOWER(r.titulo) LIKE ? ' . self::ESC . ')';
            array_push($params, $like, $like);
        }
        if (!empty($f['clienteIds'])) {
            $w[] = 'r.cliente_id IN (' . Db::marcas($f['clienteIds']) . ')';
            $params = array_merge($params, $f['clienteIds']);
        }
        if (!empty($f['herramientaIds'])) {
            $w[] = 'EXISTS (SELECT 1 FROM rq_herramientas rh WHERE rh.rq_id = r.id AND rh.herramienta_id IN (' . Db::marcas($f['herramientaIds']) . '))';
            $params = array_merge($params, $f['herramientaIds']);
        }
        if (!empty($f['estadoIds'])) {
            $w[] = 'r.estado_actual_id IN (' . Db::marcas($f['estadoIds']) . ')';
            $params = array_merge($params, $f['estadoIds']);
        }
        if (!empty($f['desde'])) { $w[] = 'r.fecha_inicio >= ?'; $params[] = $f['desde']; }
        if (!empty($f['hasta'])) { $w[] = 'r.fecha_inicio <= ?'; $params[] = $f['hasta']; }
        if (!empty($f['sinFecha'])) $w[] = 'r.fecha_inicio IS NULL';
        if (!empty($f['ventanaDesde']) && !empty($f['ventanaHasta'])) {
            // Período [inicio, fin] que toca la ventana. Sin fin = en curso: llega hasta hoy.
            $w[] = 'r.fecha_inicio IS NOT NULL';
            $w[] = 'r.fecha_inicio <= ?';
            $params[] = $f['ventanaHasta'];
            $hoyEnVentana = Util::hoy() >= $f['ventanaDesde'];
            if ($hoyEnVentana) {
                $w[] = '(r.fecha_fin >= ? OR r.fecha_fin IS NULL)';
                $params[] = $f['ventanaDesde'];
            } else {
                $w[] = '(r.fecha_fin >= ? OR (r.fecha_fin IS NULL AND r.fecha_inicio >= ?))';
                array_push($params, $f['ventanaDesde'], $f['ventanaDesde']);
            }
        }
        if (!empty($f['responsableId'])) {
            $w[] = 'EXISTS (SELECT 1 FROM rq_responsables rr WHERE rr.rq_id = r.id AND rr.usuario_id = ?)';
            $params[] = (int) $f['responsableId'];
        }
        return implode(' AND ', $w);
    }

    /** Filtros desde la URL. */
    private static function filtrosDeUrl($conEstados = true, $conFechas = true)
    {
        $f = [
            'q' => Http::consulta('q'),
            'clienteIds' => Http::consultaEnteros('clienteId'),
            'herramientaIds' => Http::consultaEnteros('herramientaId'),
            'estadoIds' => $conEstados ? Http::consultaEnteros('estadoId') : [],
            'responsableId' => ($v = Http::consulta('responsableId')) !== null && is_numeric($v) ? (int) $v : null,
        ];
        if ($conFechas) {
            $f['desde'] = Util::fecha(Http::consulta('desde'), 'desde');
            $f['hasta'] = Util::fecha(Http::consulta('hasta'), 'hasta');
        }
        return $f;
    }

    // ------------------------------------------------------------- lectura

    public static function listar($p, $u)
    {
        $f = self::filtrosDeUrl();
        $pagina = max((int) Http::consulta('pagina', 0), 0);
        $tamano = min(max((int) Http::consulta('tamano', 50), 1), self::TAMANO_MAXIMO);
        $orden = self::$ORDENABLES[Http::consulta('orden', 'actualizadoEn')] ?? 'r.actualizado_en';
        $dir = strtolower((string) Http::consulta('dir', 'desc')) === 'asc' ? 'ASC' : 'DESC';

        $params = [];
        $where = self::filtros($f, $params);
        $total = (int) Db::valor("SELECT COUNT(*) FROM requerimientos r WHERE $where", $params);
        $filas = Db::todas(self::SELECT . " WHERE $where ORDER BY $orden $dir, r.id DESC LIMIT $tamano OFFSET " . ($pagina * $tamano), $params);
        Http::json([
            'contenido' => self::resumenes($filas),
            'pagina' => $pagina,
            'tamano' => $tamano,
            'totalElementos' => $total,
            'totalPaginas' => (int) ceil($total / $tamano),
        ]);
    }

    public static function tablero($p, $u)
    {
        $f = self::filtrosDeUrl(false, false);
        $columnas = [];
        foreach (Flujo::estados() as $estado) {
            $f['estadoIds'] = [$estado['id']];
            $params = [];
            $where = self::filtros($f, $params);
            $total = (int) Db::valor("SELECT COUNT(*) FROM requerimientos r WHERE $where", $params);
            $filas = Db::todas(self::SELECT . " WHERE $where ORDER BY r.actualizado_en DESC, r.id DESC LIMIT " . self::MAX_TABLERO_POR_COLUMNA, $params);
            $columnas[] = ['estado' => $estado, 'total' => $total, 'items' => self::resumenes($filas)];
        }
        Http::json($columnas);
    }

    /** Calendario y cronograma: RQs cuyo período toca [desde, hasta] + los que aún no tienen fecha. */
    public static function calendario($p, $u)
    {
        $desde = Http::consulta('desde');
        $hasta = Http::consulta('hasta');
        try {
            $desde = Util::fecha($desde, 'desde');
            $hasta = Util::fecha($hasta, 'hasta');
        } catch (NegocioException $e) {
            $desde = $hasta = null;
        }
        if ($desde === null || $hasta === null || $hasta < $desde) {
            throw NegocioException::invalido('VENTANA_INVALIDA', 'El rango de fechas no es válido');
        }
        if (Util::dias($desde, $hasta) > 400) {
            throw NegocioException::invalido('VENTANA_GRANDE', 'El rango no puede superar 400 días');
        }
        $f = self::filtrosDeUrl(true, false);

        $f1 = $f + ['ventanaDesde' => $desde, 'ventanaHasta' => $hasta];
        $params = [];
        $where = self::filtros($f1, $params);
        $totalProg = (int) Db::valor("SELECT COUNT(*) FROM requerimientos r WHERE $where", $params);
        $prog = Db::todas(self::SELECT . " WHERE $where ORDER BY r.fecha_inicio ASC, r.id ASC LIMIT " . self::MAX_CALENDARIO, $params);

        $f2 = $f + ['sinFecha' => true];
        $params2 = [];
        $where2 = self::filtros($f2, $params2);
        $sin = Db::todas(self::SELECT . " WHERE $where2 ORDER BY r.actualizado_en DESC, r.id DESC LIMIT " . self::MAX_SIN_FECHA, $params2);

        Http::json([
            'programados' => self::resumenes($prog),
            'truncado' => $totalProg > self::MAX_CALENDARIO,
            'sinFecha' => self::resumenes($sin),
        ]);
    }

    public static function detalle($p, $u)
    {
        Http::json(self::armarDetalle(self::cargar((int) $p['id'])));
    }

    public static function historial($p, $u)
    {
        $id = (int) $p['id'];
        self::cargar($id);
        $estados = Db::todas('SELECT * FROM rq_historial_estados WHERE rq_id = ? ORDER BY creado_en DESC, id DESC', [$id]);
        $cambios = Db::todas('SELECT * FROM rq_historial_cambios WHERE rq_id = ? ORDER BY creado_en DESC, id DESC', [$id]);

        $uids = array_values(array_unique(array_merge(array_column($estados, 'usuario_id'), array_column($cambios, 'usuario_id'))));
        $nombres = [];
        if ($uids) {
            foreach (Db::todas('SELECT id, nombre FROM usuarios WHERE id IN (' . Db::marcas($uids) . ')', $uids) as $f) $nombres[(int) $f['id']] = $f['nombre'];
        }
        $estadoNombres = [];
        foreach (Db::todas('SELECT id, nombre FROM estados') as $f) $estadoNombres[(int) $f['id']] = $f['nombre'];

        $items = [];
        foreach ($estados as $e) {
            $items[] = ['tipo' => 'ESTADO', 'fecha' => Util::iso($e['creado_en']), 'usuario' => $nombres[(int) $e['usuario_id']] ?? '?', 'campo' => 'estado',
                'anterior' => $e['estado_anterior_id'] === null ? null : ($estadoNombres[(int) $e['estado_anterior_id']] ?? null),
                'nuevo' => $estadoNombres[(int) $e['estado_nuevo_id']] ?? null, 'comentario' => $e['comentario']];
        }
        foreach ($cambios as $c) {
            $items[] = ['tipo' => 'CAMBIO', 'fecha' => Util::iso($c['creado_en']), 'usuario' => $nombres[(int) $c['usuario_id']] ?? '?', 'campo' => $c['campo'],
                'anterior' => $c['valor_anterior'], 'nuevo' => $c['valor_nuevo'], 'comentario' => null];
        }
        // Orden estable por fecha descendente (los empates conservan el orden original).
        foreach ($items as $i => &$it) $it['_i'] = $i;
        unset($it);
        usort($items, function ($a, $b) {
            return $a['fecha'] === $b['fecha'] ? $a['_i'] <=> $b['_i'] : strcmp($b['fecha'], $a['fecha']);
        });
        foreach ($items as &$it) unset($it['_i']);
        Http::json($items);
    }

    // ----------------------------------------------------------- escritura

    public static function crear($p, $u)
    {
        $b = Http::cuerpo();
        (new Validar($b))
            ->patron('codigo', '/^RQEC\d{7}$/', 'El código debe tener el formato RQEC0000000')
            ->texto('titulo', true, 255)->lista('herramientaIds')->lista('responsableIds')->ok();
        $inicio = Util::fecha($b->fechaInicio ?? null, 'fechaInicio');
        $fin = Util::fecha($b->fechaFin ?? null, 'fechaFin');
        // Las fechas las acuerda el coordinador con el desarrollador: quien sube el RQ (analista/comercial) no las fija.
        if (!Permisos::puedeFechar($u)) { $inicio = null; $fin = null; }
        self::validarFechas($inicio, $fin);

        $id = Db::transaccion(function () use ($b, $u, $inicio, $fin) {
            $inicial = Flujo::estadoInicial();
            $codigo = !empty($b->codigo) ? self::reservarCodigoManual($b->codigo) : self::siguienteCodigo();
            $clienteId = self::resolverCliente($b->clienteId ?? null);
            $herramientas = self::resolverHerramientas($b->herramientaIds ?? null);

            $id = Db::insertar(
                'INSERT INTO requerimientos (codigo, titulo, cliente_id, fecha_inicio, fecha_fin, estado_actual_id, creado_por, version) VALUES (?, ?, ?, ?, ?, ?, ?, 0)',
                [$codigo, trim($b->titulo), $clienteId, $inicio, $fin, $inicial['id'], $u['id']]
            );
            foreach ($herramientas as $h) Db::ejecutar('INSERT INTO rq_herramientas (rq_id, herramienta_id) VALUES (?, ?)', [$id, $h['id']]);
            Db::ejecutar('INSERT INTO rq_contenidos (rq_id, version) VALUES (?, 0)', [$id]);
            self::registrarEstado($id, null, $inicial['id'], $u['id'], 'Creación del RQ');
            // Solo el coordinador (o el administrador) asigna responsables; si otro rol los envía, se ignoran.
            // Asignar exige fechas y deja el RQ en «Asignado».
            $ids = Permisos::gestor($u) ? self::enteros($b->responsableIds ?? []) : [];
            if ($ids) self::aplicarAsignacion(self::cargar($id), $ids, $inicio, $fin, $u, false);

            $creado = self::cargar($id);
            // Los coordinadores reciben el aviso: son quienes lo asignan a un desarrollador.
            Notificador::cambio($creado, 'RQ_CREADO', $u['nombre'] . ' creó ' . $creado['codigo'] . ' · ' . $creado['titulo'], $u, true, Usuarios::idsPorRol('COORDINADOR'));
            return $id;
        });
        Http::json(self::armarDetalle(self::cargar($id)), 201);
    }

    public static function actualizar($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        (new Validar($b))->texto('titulo', true, 255)->lista('herramientaIds')->ok();
        $inicio = Util::fecha($b->fechaInicio ?? null, 'fechaInicio');
        $fin = Util::fecha($b->fechaFin ?? null, 'fechaFin');

        Db::transaccion(function () use ($id, $b, $u, $inicio, $fin) {
            $rq = self::cargarParaEscribir($id);
            Permisos::exigirEditar($rq, $u);
            self::verificarVersion($b->version ?? null, $rq['version']);
            self::validarFechas($inicio, $fin);
            if (!Permisos::puedeFechar($u) && ($inicio !== $rq['fecha_inicio'] || $fin !== $rq['fecha_fin'])) {
                throw NegocioException::prohibido('Solo el coordinador fija las fechas de inicio y de fin');
            }
            // Un RQ ya asignado no puede quedarse sin fechas.
            if (!Util::bool($rq['e_es_inicial']) && (($rq['fecha_inicio'] !== null && $inicio === null) || ($rq['fecha_fin'] !== null && $fin === null))) {
                throw NegocioException::invalido('FECHAS_REQUERIDAS', 'Un RQ asignado necesita fecha de inicio y de fin');
            }

            $clienteId = self::resolverCliente($b->clienteId ?? null);
            $herrNuevas = self::resolverHerramientas($b->herramientaIds ?? null);
            $herrActuales = self::herramientasDe($id);
            $clienteNuevo = $clienteId === null ? null : Db::valor('SELECT nombre FROM clientes WHERE id = ?', [$clienteId]);
            $titulo = trim($b->titulo);

            $editados = [];
            if (self::cambio($id, 'titulo', $rq['titulo'], $titulo, $u['id'])) $editados[] = 'título';
            if (self::cambio($id, 'cliente', $rq['cliente_nombre'], $clienteNuevo, $u['id'])) $editados[] = 'cliente';
            if (self::cambio($id, 'herramientas', self::nombres($herrActuales), self::nombres($herrNuevas), $u['id'])) $editados[] = 'herramientas';
            if (self::cambio($id, 'fechaInicio', $rq['fecha_inicio'], $inicio, $u['id'])) $editados[] = 'fecha de inicio';
            if (self::cambio($id, 'fechaFin', $rq['fecha_fin'], $fin, $u['id'])) $editados[] = 'fecha fin';

            if ($editados) {
                Db::ejecutar(
                    'UPDATE requerimientos SET titulo = ?, cliente_id = ?, fecha_inicio = ?, fecha_fin = ?, version = version + 1, actualizado_en = NOW(6) WHERE id = ?',
                    [$titulo, $clienteId, $inicio, $fin, $id]
                );
                if (in_array('herramientas', $editados, true)) {
                    Db::ejecutar('DELETE FROM rq_herramientas WHERE rq_id = ?', [$id]);
                    foreach ($herrNuevas as $h) Db::ejecutar('INSERT INTO rq_herramientas (rq_id, herramienta_id) VALUES (?, ?)', [$id, $h['id']]);
                }
                Notificador::cambio($rq, 'RQ_EDITADO', $u['nombre'] . ' editó ' . $rq['codigo'] . ' (' . implode(', ', $editados) . ')', $u, true);
            }
        });
        Http::json(self::armarDetalle(self::cargar($id)));
    }

    public static function guardarContenido($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        Db::transaccion(function () use ($id, $b, $u) {
            Permisos::exigirEditar(self::cargarParaEscribir($id), $u);
            $contenido = $b->contenido ?? null;
            $existente = Db::una('SELECT version FROM rq_contenidos WHERE rq_id = ? FOR UPDATE', [$id]);
            $json = $contenido === null ? null : json_encode($contenido, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $resumen = TextoPlano::extracto($contenido, self::LARGO_EXTRACTO);
            if ($existente) {
                self::verificarVersion($b->version ?? null, $existente['version']);
                Db::ejecutar('UPDATE rq_contenidos SET contenido = ?, resumen_texto = ?, actualizado_por = ?, version = version + 1 WHERE rq_id = ?',
                    [$json, $resumen, $u['id'], $id]);
            } else {
                Db::ejecutar('INSERT INTO rq_contenidos (rq_id, contenido, resumen_texto, actualizado_por, version) VALUES (?, ?, ?, ?, 0)',
                    [$id, $json, $resumen, $u['id']]);
            }
            // el RQ "se movió": sube en el orden por actualización
            Db::ejecutar('UPDATE requerimientos SET version = version + 1, actualizado_en = NOW(6) WHERE id = ?', [$id]);
        });
        Http::json(self::armarDetalle(self::cargar($id)));
    }

    public static function responsables($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        (new Validar($b))->lista('usuarioIds', true)->ok();
        // Las fechas son opcionales en la petición (si no vienen se conservan las actuales), pero para asignar hacen falta.
        $traeInicio = property_exists($b, 'fechaInicio');
        $traeFin = property_exists($b, 'fechaFin');
        $inicioNuevo = Util::fecha($b->fechaInicio ?? null, 'fechaInicio');
        $finNuevo = Util::fecha($b->fechaFin ?? null, 'fechaFin');
        Db::transaccion(function () use ($id, $b, $u, $traeInicio, $traeFin, $inicioNuevo, $finNuevo) {
            $rq = self::cargarParaEscribir($id);
            self::verificarVersion($b->version ?? null, $rq['version']);
            $inicio = $traeInicio ? $inicioNuevo : $rq['fecha_inicio'];
            $fin = $traeFin ? $finNuevo : $rq['fecha_fin'];
            self::aplicarAsignacion($rq, self::enteros($b->usuarioIds), $inicio, $fin, $u, true);
        });
        Http::json(self::armarDetalle(self::cargar($id)));
    }

    public static function transicion($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        (new Validar($b))->requerido('estadoDestinoId')->texto('comentario', false, 500)->ok();
        Db::transaccion(function () use ($id, $b, $u) {
            $rq = self::cargarParaEscribir($id);
            Permisos::exigirAtender($rq, $u); // solo coordinador/administrador o el desarrollador asignado
            $origen = Flujo::estado((int) $rq['estado_actual_id']);
            $destino = Flujo::estado((int) $b->estadoDestinoId);
            Flujo::validarTransicion($origen, $destino, $u['roles']);

            // Empezar a trabajar exige que el coordinador ya haya asignado: responsable e inicio/fin.
            if (in_array($destino['codigo'], ['ASIGNADO', 'EN_DESARROLLO'], true)) {
                $hayResp = Db::una('SELECT 1 FROM rq_responsables WHERE rq_id = ? LIMIT 1', [$id]) !== null;
                if (!$hayResp || $rq['fecha_inicio'] === null || $rq['fecha_fin'] === null) {
                    throw NegocioException::invalido('SIN_ASIGNAR', 'Para pasar a ' . $destino['nombre'] . ' el RQ necesita responsable y fechas de inicio y fin: usa «Asignar»');
                }
            }
            // fecha_fin es el plazo que fijó el coordinador: no se toca. terminado_en guarda cuándo se confirmó de verdad.
            if (Util::bool($destino['es_final'])) {
                Db::ejecutar('UPDATE requerimientos SET estado_actual_id = ?, terminado_en = NOW(6), version = version + 1, actualizado_en = NOW(6) WHERE id = ?', [$destino['id'], $id]);
            } else {
                Db::ejecutar('UPDATE requerimientos SET estado_actual_id = ?, terminado_en = NULL, version = version + 1, actualizado_en = NOW(6) WHERE id = ?', [$destino['id'], $id]);
            }
            self::registrarEstado($id, $origen['id'], $destino['id'], $u['id'], $b->comentario ?? null);
            $comentario = Util::textoONulo($b->comentario ?? null);
            $nota = $comentario === null ? '' : ' — «' . $comentario . '»';
            if ($destino['codigo'] === 'CALIDAD') {
                // Entregado: el coordinador (y el administrador) deben confirmar el cierre.
                $gestores = array_merge(Usuarios::idsPorRol('COORDINADOR'), Usuarios::idsPorRol('ADMIN'));
                Notificador::cambio($rq, 'RQ_ENTREGADO', $u['nombre'] . ' entregó ' . $rq['codigo'] . ' a Calidad — falta confirmar' . $nota, $u, true, $gestores);
            } else {
                Notificador::cambio($rq, 'ESTADO', $u['nombre'] . ' movió ' . $rq['codigo'] . ' de ' . $origen['nombre'] . ' a ' . $destino['nombre'] . $nota, $u, true);
            }
        });
        Http::json(self::armarDetalle(self::cargar($id)));
    }

    /** Portada de la tarjeta (estilo Trello): una imagen subida o un color sólido; ambos nulos = sin portada. */
    public static function portada($p, $u)
    {
        $id = (int) $p['id'];
        $b = Http::cuerpo();
        $url = Util::textoONulo($b->url ?? null);
        $color = Util::textoONulo($b->color ?? null);
        if ($url !== null && !preg_match('/^\/api\/imagenes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $url)) {
            throw NegocioException::invalido('PORTADA_INVALIDA', 'La imagen de portada no es válida');
        }
        if ($color !== null && !preg_match('/^#[0-9A-Fa-f]{6}$/', $color)) {
            throw NegocioException::invalido('PORTADA_INVALIDA', 'El color de portada no es válido');
        }
        Db::transaccion(function () use ($id, $u, $url, $color) {
            $rq = self::cargarParaEscribir($id);
            Permisos::exigirEditar($rq, $u);
            $colorFinal = $url !== null ? null : $color; // la imagen manda sobre el color
            if ($rq['portada_url'] !== $url || $rq['portada_color'] !== $colorFinal) {
                Db::ejecutar('UPDATE requerimientos SET portada_url = ?, portada_color = ?, version = version + 1 WHERE id = ?', [$url, $colorFinal, $id]);
            }
            Notificador::cambio($rq, 'PORTADA', $u['nombre'] . ' cambió la portada de ' . $rq['codigo'], $u, false);
        });
        Http::json(self::armarDetalle(self::cargar($id)));
    }

    public static function eliminar($p, $u)
    {
        $id = (int) $p['id'];
        Db::transaccion(function () use ($id, $u) {
            self::eliminarEnTransaccion($id, $u);
        });
        Http::sinContenido();
    }

    /** Borrado lógico; también lo usa la aprobación de una solicitud de eliminación. */
    public static function eliminarEnTransaccion($id, array $actor)
    {
        $rq = self::cargarParaEscribir($id);
        Db::ejecutar('UPDATE requerimientos SET eliminado_en = NOW(6), version = version + 1 WHERE id = ?', [$id]);
        Db::ejecutar(
            "UPDATE solicitudes_eliminacion SET estado = 'APROBADA', resuelto_por = ?, resuelto_en = NOW(6), comentario_admin = 'RQ eliminado por un administrador' WHERE rq_id = ? AND estado = 'PENDIENTE'",
            [$actor['id'], $id]
        );
        Notificador::cambio($rq, 'RQ_ELIMINADO', $actor['nombre'] . ' eliminó ' . $rq['codigo'], $actor, true);
    }

    // ------------------------------------------------------------- helpers

    private static function enteros($lista)
    {
        $res = [];
        foreach ((array) $lista as $v) {
            if (is_int($v) || (is_string($v) && ctype_digit($v))) $res[] = (int) $v;
            else throw NegocioException::validacion(['ids' => 'valor no válido']);
        }
        return array_values(array_unique($res));
    }

    private static function siguienteCodigo()
    {
        $c = Db::una('SELECT valor FROM contadores WHERE nombre = ? FOR UPDATE', [self::CONTADOR]);
        if (!$c) throw new RuntimeException('Falta el contador RQ');
        $nuevo = (int) $c['valor'] + 1;
        Db::ejecutar('UPDATE contadores SET valor = ? WHERE nombre = ?', [$nuevo, self::CONTADOR]);
        return sprintf('RQEC%07d', $nuevo);
    }

    /** Código dado a mano (migración desde Smartsheet): debe ser único y adelanta el contador si hace falta. */
    private static function reservarCodigoManual($codigo)
    {
        if (Db::una('SELECT id FROM requerimientos WHERE codigo = ?', [$codigo])) {
            throw NegocioException::conflicto('CODIGO_DUPLICADO', 'Ya existe el requerimiento ' . $codigo);
        }
        $c = Db::una('SELECT valor FROM contadores WHERE nombre = ? FOR UPDATE', [self::CONTADOR]);
        if (!$c) throw new RuntimeException('Falta el contador RQ');
        $numero = (int) substr($codigo, 4);
        if ($numero > (int) $c['valor']) Db::ejecutar('UPDATE contadores SET valor = ? WHERE nombre = ?', [$numero, self::CONTADOR]);
        return $codigo;
    }

    private static function validarFechas($inicio, $fin)
    {
        if ($inicio !== null && $fin !== null && $fin < $inicio) {
            throw NegocioException::invalido('FECHAS_INVALIDAS', 'La fecha fin no puede ser anterior a la fecha de inicio');
        }
    }

    private static function verificarVersion($recibida, $actual)
    {
        if ($recibida !== null && (int) $recibida !== (int) $actual) {
            throw NegocioException::conflicto('CONFLICTO_VERSION', 'Alguien más modificó este registro. Recarga e inténtalo de nuevo.');
        }
    }

    private static function resolverCliente($id)
    {
        if ($id === null) return null;
        if (!Db::una('SELECT id FROM clientes WHERE id = ?', [(int) $id])) throw NegocioException::noEncontrado('Cliente', $id);
        return (int) $id;
    }

    /** @return array[] {id, nombre} ordenadas por nombre */
    private static function resolverHerramientas($ids)
    {
        $ids = self::enteros($ids ?? []);
        if (!$ids) return [];
        $filas = Db::todas('SELECT id, nombre FROM herramientas WHERE id IN (' . Db::marcas($ids) . ') ORDER BY nombre', $ids);
        if (count($filas) !== count($ids)) throw NegocioException::invalido('HERRAMIENTA_INVALIDA', 'Alguna de las herramientas no existe');
        return $filas;
    }

    private static function herramientasDe($rqId)
    {
        return Db::todas('SELECT h.id, h.nombre FROM rq_herramientas rh JOIN herramientas h ON h.id = rh.herramienta_id WHERE rh.rq_id = ? ORDER BY h.nombre', [$rqId]);
    }

    private static function nombres(array $filas)
    {
        if (!$filas) return null;
        $n = array_column($filas, 'nombre');
        sort($n);
        return implode(', ', $n);
    }

    /**
     * Asigna responsables y fija inicio/fin en un solo paso, y mueve el RQ entre Pendiente y Asignado:
     *  · con responsables → exige inicio y fin, y un RQ Pendiente pasa a «Asignado»;
     *  · sin responsables → un RQ «Asignado» vuelve a Pendiente; uno ya en desarrollo (o más allá) no puede quedarse sin responsable.
     * Debe llamarse dentro de una transacción con el RQ bloqueado. Si falta la migración V10 (no existe «Asignado»), solo asigna.
     */
    private static function aplicarAsignacion(array $rq, array $ids, $inicio, $fin, array $u, $notificar)
    {
        $id = (int) $rq['id'];
        $actual = Flujo::estado((int) $rq['estado_actual_id']);
        $asignado = Flujo::porCodigo('ASIGNADO');
        $pendiente = Flujo::porCodigo('PENDIENTE');
        $ids = array_values(array_unique($ids));

        if ($asignado) {
            if ($ids && ($inicio === null || $fin === null)) {
                throw NegocioException::invalido('FECHAS_REQUERIDAS', 'Para asignar hay que indicar la fecha de inicio y la de fin');
            }
            if (!$ids && in_array($actual['codigo'], ['EN_DESARROLLO', 'CALIDAD', 'TERMINADO'], true)) {
                throw NegocioException::invalido('SIN_RESPONSABLE', 'Un RQ en «' . $actual['nombre'] . '» necesita al menos un responsable');
            }
        }
        self::validarFechas($inicio, $fin);

        $antes = self::nombresResponsables($id);
        $nuevos = self::asignarResponsables($id, $ids);
        $despues = self::nombresResponsables($id);
        $huboCambio = self::cambio($id, 'responsables', $antes, $despues, $u['id']);
        // Las fechas solo se tocan si se asignó a alguien (quitar a todos conserva las fechas).
        if ($ids) {
            $huboFechas = self::cambio($id, 'fechaInicio', $rq['fecha_inicio'], $inicio, $u['id']);
            $huboFechas = self::cambio($id, 'fechaFin', $rq['fecha_fin'], $fin, $u['id']) || $huboFechas;
            if ($huboFechas) Db::ejecutar('UPDATE requerimientos SET fecha_inicio = ?, fecha_fin = ? WHERE id = ?', [$inicio, $fin, $id]);
        } else {
            $huboFechas = false;
        }

        $nuevoEstado = null;
        if ($asignado && $ids && $actual['codigo'] === 'PENDIENTE') $nuevoEstado = $asignado;
        elseif ($asignado && $pendiente && !$ids && $actual['codigo'] === 'ASIGNADO') $nuevoEstado = $pendiente;
        if ($nuevoEstado) {
            Db::ejecutar('UPDATE requerimientos SET estado_actual_id = ? WHERE id = ?', [$nuevoEstado['id'], $id]);
            self::registrarEstado($id, $actual['id'], $nuevoEstado['id'], $u['id'], $ids ? 'Asignado por ' . $u['nombre'] : 'Sin responsables');
        }
        Db::ejecutar('UPDATE requerimientos SET version = version + 1, actualizado_en = NOW(6) WHERE id = ?', [$id]);

        if ($notificar && ($huboCambio || $huboFechas || $nuevoEstado)) {
            if ($ids) {
                $texto = $u['nombre'] . ' asignó ' . $rq['codigo'] . ' a ' . $despues . ' (' . Util::fechaCorta($inicio) . ' al ' . Util::fechaCorta($fin) . ')';
            } else {
                $texto = $u['nombre'] . ' dejó ' . $rq['codigo'] . ' sin responsables';
            }
            Notificador::cambio($rq, 'RESPONSABLES', $texto, $u, true, $nuevos);
        }
        return $nuevos;
    }

    /** @return int[] ids de los usuarios recién asignados (no estaban antes) */
    private static function asignarResponsables($rqId, array $usuarioIds)
    {
        $usuarioIds = array_values(array_unique($usuarioIds));
        if ($usuarioIds) {
            $encontrados = Db::todas('SELECT id, activo FROM usuarios WHERE id IN (' . Db::marcas($usuarioIds) . ')', $usuarioIds);
            if (count($encontrados) !== count($usuarioIds)) throw NegocioException::invalido('RESPONSABLE_INVALIDO', 'Alguno de los responsables no existe');
            foreach ($encontrados as $e) {
                if (!Util::bool($e['activo'])) throw NegocioException::invalido('RESPONSABLE_INACTIVO', 'No se puede asignar un usuario desactivado');
            }
        }
        $actuales = array_map('intval', array_column(Db::todas('SELECT usuario_id FROM rq_responsables WHERE rq_id = ?', [$rqId]), 'usuario_id'));
        foreach (array_diff($actuales, $usuarioIds) as $sale) {
            Db::ejecutar('DELETE FROM rq_responsables WHERE rq_id = ? AND usuario_id = ?', [$rqId, $sale]);
        }
        $nuevos = array_values(array_diff($usuarioIds, $actuales));
        foreach ($nuevos as $uid) {
            Db::ejecutar('INSERT INTO rq_responsables (rq_id, usuario_id) VALUES (?, ?)', [$rqId, $uid]);
        }
        return $nuevos;
    }

    private static function nombresResponsables($rqId)
    {
        $n = array_column(Db::todas('SELECT u.nombre FROM rq_responsables rr JOIN usuarios u ON u.id = rr.usuario_id WHERE rr.rq_id = ?', [$rqId]), 'nombre');
        if (!$n) return null;
        sort($n);
        return implode(', ', $n);
    }

    private static function registrarEstado($rqId, $anterior, $nuevo, $usuarioId, $comentario)
    {
        Db::ejecutar('INSERT INTO rq_historial_estados (rq_id, estado_anterior_id, estado_nuevo_id, usuario_id, comentario) VALUES (?, ?, ?, ?, ?)',
            [$rqId, $anterior, $nuevo, $usuarioId, Util::textoONulo($comentario)]);
    }

    private static function cambio($rqId, $campo, $antes, $despues, $usuarioId)
    {
        $a = $antes === null ? null : (string) $antes;
        $d = $despues === null ? null : (string) $despues;
        if ($a === $d) return false;
        Db::ejecutar('INSERT INTO rq_historial_cambios (rq_id, campo, valor_anterior, valor_nuevo, usuario_id) VALUES (?, ?, ?, ?, ?)',
            [$rqId, $campo, Util::recortar($a, 500), Util::recortar($d, 500), $usuarioId]);
        return true;
    }

    // ------------------------------------------------------- armado de DTOs

    /** Duración en días entre inicio y fin; si aún no hay fin, los transcurridos hasta hoy. Nunca negativa. */
    private static function duracion(array $r)
    {
        if ($r['fecha_inicio'] === null) return null;
        $hasta = $r['fecha_fin'] !== null ? $r['fecha_fin'] : Util::hoy();
        return max(0, Util::dias($r['fecha_inicio'], $hasta));
    }

    /** Resumen de varios RQs con consultas agrupadas (sin N+1). */
    public static function resumenes(array $filas)
    {
        if (!$filas) return [];
        $ids = array_map('intval', array_column($filas, 'id'));
        $in = Db::marcas($ids);

        $herr = [];
        foreach (Db::todas("SELECT rh.rq_id, h.id, h.nombre FROM rq_herramientas rh JOIN herramientas h ON h.id = rh.herramienta_id WHERE rh.rq_id IN ($in) ORDER BY h.nombre", $ids) as $h) {
            $herr[(int) $h['rq_id']][] = ['id' => (int) $h['id'], 'nombre' => $h['nombre']];
        }
        $resp = [];
        foreach (Db::todas("SELECT rr.rq_id, rr.usuario_id, u.nombre, u.correo, rr.rol_en_rq FROM rq_responsables rr JOIN usuarios u ON u.id = rr.usuario_id WHERE rr.rq_id IN ($in) ORDER BY rr.creado_en, rr.usuario_id", $ids) as $r) {
            $resp[(int) $r['rq_id']][] = ['usuarioId' => (int) $r['usuario_id'], 'nombre' => $r['nombre'], 'correo' => $r['correo'], 'rolEnRq' => $r['rol_en_rq']];
        }
        $extractos = [];
        foreach (Db::todas("SELECT rq_id, resumen_texto FROM rq_contenidos WHERE rq_id IN ($in)", $ids) as $c) $extractos[(int) $c['rq_id']] = $c['resumen_texto'];
        $adj = [];
        foreach (Db::todas("SELECT rq_id, COUNT(*) AS n FROM adjuntos_rq WHERE rq_id IN ($in) AND eliminado_en IS NULL AND tipo = 'ADJUNTO' GROUP BY rq_id", $ids) as $a) $adj[(int) $a['rq_id']] = (int) $a['n'];
        $com = [];
        foreach (Db::todas("SELECT rq_id, COUNT(*) AS n FROM rq_comentarios WHERE rq_id IN ($in) AND eliminado_en IS NULL GROUP BY rq_id", $ids) as $a) $com[(int) $a['rq_id']] = (int) $a['n'];
        $chk = [];
        foreach (Db::todas("SELECT rq_id, COUNT(*) AS total, SUM(CASE WHEN hecho = 1 THEN 1 ELSE 0 END) AS hechos FROM rq_checklist WHERE rq_id IN ($in) GROUP BY rq_id", $ids) as $a) {
            $chk[(int) $a['rq_id']] = [(int) $a['total'], (int) $a['hechos']];
        }

        $fas = [];
        foreach (Db::todas("SELECT rq_id, COUNT(*) AS total, SUM(CASE WHEN estado = 'FINALIZADO' THEN 1 ELSE 0 END) AS hechas FROM rq_fases WHERE rq_id IN ($in) GROUP BY rq_id", $ids) as $a) {
            $fas[(int) $a['rq_id']] = [(int) $a['total'], (int) $a['hechas']];
        }

        $creadores = [];
        $uids = array_values(array_unique(array_map('intval', array_column($filas, 'creado_por'))));
        if ($uids) foreach (Db::todas('SELECT id, nombre FROM usuarios WHERE id IN (' . Db::marcas($uids) . ')', $uids) as $a) $creadores[(int) $a['id']] = $a['nombre'];
        $sol = Solicitud::de($ids);

        $res = [];
        foreach ($filas as $r) {
            $id = (int) $r['id'];
            $res[] = [
                'id' => $id,
                'codigo' => $r['codigo'],
                'titulo' => $r['titulo'],
                'cliente' => $r['cliente_id'] === null ? null : ['id' => (int) $r['cliente_id'], 'nombre' => $r['cliente_nombre']],
                'herramientas' => $herr[$id] ?? [],
                'estado' => Flujo::dtoEstado($r, 'e_'),
                'fechaInicio' => $r['fecha_inicio'],
                'fechaFin' => $r['fecha_fin'],
                'duracionDias' => self::duracion($r),
                'enCurso' => $r['fecha_fin'] === null && $r['fecha_inicio'] !== null,
                'responsables' => $resp[$id] ?? [],
                'extracto' => $extractos[$id] ?? null,
                'adjuntos' => $adj[$id] ?? 0,
                'comentarios' => $com[$id] ?? 0,
                'checklistTotal' => ($chk[$id] ?? [0, 0])[0],
                'checklistHechos' => ($chk[$id] ?? [0, 0])[1],
                'fasesTotal' => ($fas[$id] ?? [0, 0])[0],
                'fasesFinalizadas' => ($fas[$id] ?? [0, 0])[1],
                'creadoPorId' => (int) $r['creado_por'],
                'creadoPor' => $creadores[(int) $r['creado_por']] ?? null,
                'direccion' => $sol[$id]['direccion'] ?? null,
                'portadaUrl' => $r['portada_url'],
                'portadaColor' => $r['portada_color'],
                'version' => (int) $r['version'],
                'creadoEn' => Util::iso($r['creado_en']),
                'actualizadoEn' => Util::iso($r['actualizado_en']),
                'terminadoEn' => Util::iso($r['terminado_en']),
            ];
        }
        return $res;
    }

    public static function armarDetalle(array $rq)
    {
        $c = Db::una('SELECT contenido, version FROM rq_contenidos WHERE rq_id = ?', [$rq['id']]);
        $creador = Db::valor('SELECT nombre FROM usuarios WHERE id = ?', [$rq['creado_por']]);
        return [
            'rq' => self::resumenes([$rq])[0],
            'contenido' => $c && $c['contenido'] !== null ? json_decode($c['contenido']) : null,
            'contenidoVersion' => $c ? (int) $c['version'] : null,
            'creadoPor' => $creador,
        ];
    }
}
