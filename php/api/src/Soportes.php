<?php

/**
 * Soportes: interrupciones no planificadas (alguien pide ayuda con una app) que registra la propia persona que las atiende
 * (desarrollador, coordinador o administrador); nadie se los asigna. Sirven para los indicadores: en qué se fue el tiempo.
 * No hay cronómetro manual: el soporte nace «en curso» con la hora de inicio, se cierra con un botón y los minutos se calculan solos
 * (se pueden corregir). También se puede registrar uno que ya terminó indicando cuántos minutos tomó.
 */
class Soportes
{
    const MAX_MINUTOS = 1440;
    const MINUTOS_POR_DEFECTO_MAX = 480; // un soporte olvidado abierto no cuenta más de 8 h salvo que se corrija
    const ESTANCADO_MIN = 480;           // abierto 8 h o más: estancado (alerta al coordinador, al administrador y a la propia persona)
    const CRITICO_MIN = 1440;            // abierto 1 día o más
    const MAX_EVIDENCIA = 5 * 1024 * 1024;

    const SELECT = 'SELECT s.*, u.nombre AS usuario_nombre, c.nombre AS cliente_nombre, h.nombre AS herramienta_nombre, ev.url AS evidencia_url,
            TIMESTAMPDIFF(MINUTE, s.inicio, COALESCE(s.cierre, NOW(6))) AS transcurridos
        FROM soportes s JOIN usuarios u ON u.id = s.usuario_id LEFT JOIN clientes c ON c.id = s.cliente_id LEFT JOIN herramientas h ON h.id = s.herramienta_id
        LEFT JOIN soporte_evidencias ev ON ev.soporte_id = s.id';

    private static $tablasListas = false;

    /**
     * Crea (una vez por petición) las tablas auxiliares si aún no existen, como `presencia` y `usuario_fotos`: no hace falta migración.
     *  - soporte_evidencias: la imagen del correo que concluye el soporte (obligatoria para cerrar uno en curso)
     *  - soporte_avisos: qué alertas de «estancado» ya se enviaron (una por soporte y nivel)
     */
    public static function asegurar()
    {
        if (self::$tablasListas) return;
        Db::ejecutar('CREATE TABLE IF NOT EXISTS soporte_evidencias (
            soporte_id BIGINT NOT NULL PRIMARY KEY,
            url VARCHAR(200) NOT NULL,
            subido_en DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
            CONSTRAINT fk_evidencia_soporte FOREIGN KEY (soporte_id) REFERENCES soportes (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
        Db::ejecutar('CREATE TABLE IF NOT EXISTS soporte_avisos (
            soporte_id BIGINT NOT NULL,
            nivel VARCHAR(10) NOT NULL,
            creado_en DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
            PRIMARY KEY (soporte_id, nivel),
            CONSTRAINT fk_aviso_soporte FOREIGN KEY (soporte_id) REFERENCES soportes (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
        self::$tablasListas = true;
    }

    public static function dto(array $s)
    {
        $abierto = $s['cierre'] === null;
        return [
            'id' => (int) $s['id'],
            'usuarioId' => (int) $s['usuario_id'],
            'usuario' => $s['usuario_nombre'],
            'titulo' => $s['titulo'],
            'cliente' => $s['cliente_id'] === null ? null : ['id' => (int) $s['cliente_id'], 'nombre' => $s['cliente_nombre']],
            'herramienta' => $s['herramienta_id'] === null ? null : ['id' => (int) $s['herramienta_id'], 'nombre' => $s['herramienta_nombre']],
            'nota' => $s['nota'],
            'inicio' => Util::iso($s['inicio']),
            'cierre' => Util::iso($s['cierre']),
            'enCurso' => $abierto,
            'minutos' => $abierto ? (int) $s['transcurridos'] : (int) $s['minutos'],
            'evidenciaUrl' => $s['evidencia_url'] ?? null,
            'estancado' => $abierto && (int) $s['transcurridos'] >= self::ESTANCADO_MIN,
            'critico' => $abierto && (int) $s['transcurridos'] >= self::CRITICO_MIN,
        ];
    }

    private static function cargar($id)
    {
        self::asegurar();
        $s = Db::una(self::SELECT . ' WHERE s.id = ?', [$id]);
        if (!$s) throw NegocioException::noEncontrado('Soporte', $id);
        return $s;
    }

    private static function exigirDuenoOGestor(array $s, array $u)
    {
        if ((int) $s['usuario_id'] !== (int) $u['id'] && !Permisos::gestor($u)) throw NegocioException::prohibido('Este soporte lo registró otra persona');
    }

    private static function entero($v, $campo, $min, $max)
    {
        if (!is_int($v) && !(is_string($v) && ctype_digit($v))) throw NegocioException::validacion([$campo => 'debe ser un número entero']);
        $n = (int) $v;
        if ($n < $min || $n > $max) throw NegocioException::validacion([$campo => "debe estar entre $min y $max"]);
        return $n;
    }

    private static function catalogo($tabla, $id, $campo)
    {
        if ($id === null || $id === '' || $id === 0) return null;
        if (!is_int($id) && !(is_string($id) && ctype_digit($id))) throw NegocioException::validacion([$campo => 'valor no válido']);
        if (!Db::una("SELECT 1 FROM $tabla WHERE id = ?", [(int) $id])) throw NegocioException::invalido(strtoupper($campo) . '_INVALIDO', 'No existe el elemento elegido');
        return (int) $id;
    }

    /** GET /api/soportes?usuarioId=&desde=&hasta=&abiertos=: cada quien ve los suyos; el coordinador, los de cualquiera. */
    public static function listar($p, $u)
    {
        self::asegurar();
        $w = ['1 = 1'];
        $params = [];
        if (!Permisos::gestor($u)) {
            $w[] = 's.usuario_id = ?';
            $params[] = $u['id'];
        } elseif (Http::consulta('usuarioId') !== null) {
            $w[] = 's.usuario_id = ?';
            $params[] = (int) Http::consulta('usuarioId');
        }
        $desde = Util::fecha(Http::consulta('desde'), 'desde');
        $hasta = Util::fecha(Http::consulta('hasta'), 'hasta');
        if ($desde) { $w[] = 's.inicio >= ?'; $params[] = $desde . ' 00:00:00'; }
        if ($hasta) { $w[] = 's.inicio < ?'; $params[] = date('Y-m-d', strtotime($hasta . ' +1 day')) . ' 00:00:00'; }
        if (Http::consultaBool('abiertos', false)) $w[] = 's.cierre IS NULL';
        $limite = min(max((int) Http::consulta('limite', 100), 1), 300);
        Http::json(array_map([self::class, 'dto'], Db::todas(self::SELECT . ' WHERE ' . implode(' AND ', $w) . " ORDER BY s.inicio DESC, s.id DESC LIMIT $limite", $params)));
    }

    /** POST /api/soportes {titulo, clienteId?, herramientaId?, nota?, terminado?, minutos?} */
    public static function crear($p, $u)
    {
        $b = Http::cuerpo();
        (new Validar($b))->texto('titulo', true, 255)->texto('nota', false, 1000)->ok();
        $cliente = self::catalogo('clientes', $b->clienteId ?? null, 'clienteId');
        $herramienta = self::catalogo('herramientas', $b->herramientaId ?? null, 'herramientaId');
        $terminado = !empty($b->terminado);
        $nota = Util::textoONulo($b->nota ?? null);
        if ($terminado) {
            $min = self::entero($b->minutos ?? null, 'minutos', 1, self::MAX_MINUTOS);
            $id = Db::insertar('INSERT INTO soportes (usuario_id, titulo, cliente_id, herramienta_id, nota, inicio, cierre, minutos) VALUES (?, ?, ?, ?, ?, NOW(6) - INTERVAL ' . $min . ' MINUTE, NOW(6), ?)',
                [$u['id'], trim($b->titulo), $cliente, $herramienta, $nota, $min]);
        } else {
            $id = Db::insertar('INSERT INTO soportes (usuario_id, titulo, cliente_id, herramienta_id, nota, inicio) VALUES (?, ?, ?, ?, ?, NOW(6))',
                [$u['id'], trim($b->titulo), $cliente, $herramienta, $nota]);
        }
        Http::json(self::dto(self::cargar($id)), 201);
    }

    /** POST /api/soportes/{id}/cerrar {minutos?}: por defecto, el tiempo transcurrido. */
    public static function cerrar($p, $u)
    {
        $s = self::cargar((int) $p['id']);
        self::exigirDuenoOGestor($s, $u);
        if ($s['cierre'] !== null) throw NegocioException::conflicto('YA_CERRADO', 'Este soporte ya estaba cerrado');
        if (empty($s['evidencia_url'])) {
            throw NegocioException::invalido('EVIDENCIA_REQUERIDA', 'Para cerrar el soporte sube la imagen del correo que lo concluye');
        }
        $b = Http::cuerpo();
        $min = isset($b->minutos) ? self::entero($b->minutos, 'minutos', 1, self::MAX_MINUTOS) : max(1, min((int) $s['transcurridos'], self::MINUTOS_POR_DEFECTO_MAX));
        Db::ejecutar('UPDATE soportes SET cierre = NOW(6), minutos = ? WHERE id = ?', [$min, $s['id']]);
        Http::json(self::dto(self::cargar((int) $s['id'])));
    }

    /** PUT /api/soportes/{id} {titulo, clienteId?, herramientaId?, nota?, minutos?} */
    public static function actualizar($p, $u)
    {
        $s = self::cargar((int) $p['id']);
        self::exigirDuenoOGestor($s, $u);
        $b = Http::cuerpo();
        (new Validar($b))->texto('titulo', true, 255)->texto('nota', false, 1000)->ok();
        $cliente = self::catalogo('clientes', $b->clienteId ?? null, 'clienteId');
        $herramienta = self::catalogo('herramientas', $b->herramientaId ?? null, 'herramientaId');
        $min = $s['cierre'] !== null && isset($b->minutos) ? self::entero($b->minutos, 'minutos', 1, self::MAX_MINUTOS) : $s['minutos'];
        Db::ejecutar('UPDATE soportes SET titulo = ?, cliente_id = ?, herramienta_id = ?, nota = ?, minutos = ? WHERE id = ?',
            [trim($b->titulo), $cliente, $herramienta, Util::textoONulo($b->nota ?? null), $min, $s['id']]);
        Http::json(self::dto(self::cargar((int) $s['id'])));
    }

    public static function eliminar($p, $u)
    {
        $s = self::cargar((int) $p['id']);
        self::exigirDuenoOGestor($s, $u);
        Db::ejecutar('DELETE FROM soportes WHERE id = ?', [$s['id']]);
        if (!empty($s['evidencia_url'])) Adjuntos::borrarImagenPorUrl($s['evidencia_url']);
        Http::sinContenido();
    }

    /** POST /api/soportes/{id}/evidencia (multipart, campo «archivo»): la imagen del correo que concluye el soporte. Reemplaza la anterior. */
    public static function subirEvidencia($p, $u)
    {
        $s = self::cargar((int) $p['id']);
        self::exigirDuenoOGestor($s, $u);
        $nueva = Adjuntos::guardarImagenPropia($u, self::MAX_EVIDENCIA);
        $url = '/api/imagenes/' . $nueva['clave_almacenamiento'];
        Db::ejecutar('INSERT INTO soporte_evidencias (soporte_id, url) VALUES (?, ?) ON DUPLICATE KEY UPDATE url = VALUES(url), subido_en = CURRENT_TIMESTAMP(6)', [$s['id'], $url]);
        if (!empty($s['evidencia_url'])) Adjuntos::borrarImagenPorUrl($s['evidencia_url']);
        Http::json(self::dto(self::cargar((int) $s['id'])), 201);
    }

    /**
     * POST /api/soportes/{id}/ayuda {mensaje?}: la persona avisa a coordinadores y administradores (campana) de que está atascada con este soporte.
     * Como mucho un aviso cada 5 minutos por persona, para que no se use como timbre.
     */
    public static function pedirAyuda($p, $u)
    {
        $s = self::cargar((int) $p['id']);
        if ((int) $s['usuario_id'] !== (int) $u['id']) throw NegocioException::prohibido('Solo quien atiende el soporte puede pedir ayuda por él');
        if ($s['cierre'] !== null) throw NegocioException::conflicto('YA_CERRADO', 'Este soporte ya está cerrado');
        $b = Http::cuerpo();
        (new Validar($b))->texto('mensaje', false, 300)->ok();
        if (Db::una("SELECT 1 FROM notificaciones WHERE actor_id = ? AND tipo = 'SOPORTE_AYUDA' AND creado_en > NOW(6) - INTERVAL 5 MINUTE LIMIT 1", [$u['id']])) {
            throw NegocioException::conflicto('AYUDA_RECIENTE', 'Ya avisaste hace pocos minutos. Espera un poco o habla directamente con el coordinador.');
        }
        $extra = Util::textoONulo($b->mensaje ?? null);
        $texto = $u['nombre'] . ' pide ayuda con el soporte «' . Util::recortar($s['titulo'], 100) . '» (lleva ' . self::duracion((int) $s['transcurridos']) . ')' . ($extra === null ? '' : ': ' . $extra);
        $destinatarios = array_unique(array_merge(Usuarios::idsPorRol('ADMIN'), Usuarios::idsPorRol('COORDINADOR')));
        $enviados = 0;
        foreach ($destinatarios as $uid) {
            if ((int) $uid === (int) $u['id']) continue;
            Db::ejecutar("INSERT INTO notificaciones (usuario_id, rq_id, tipo, mensaje, actor_id) VALUES (?, NULL, 'SOPORTE_AYUDA', ?, ?)", [$uid, Util::recortar($texto, 400), $u['id']]);
            $enviados++;
        }
        Http::json(['avisados' => $enviados]);
    }

    private static function duracion($min)
    {
        return $min >= 60 ? floor($min / 60) . ' h ' . ($min % 60) . ' min' : $min . ' min';
    }
}
