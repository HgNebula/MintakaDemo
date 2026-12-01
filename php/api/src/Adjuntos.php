<?php

/** Adjuntos de un RQ e imágenes (editor, portadas, fondos). El binario vive en el almacenamiento; aquí solo metadatos. */
class Adjuntos
{
    private static $EXTENSIONES_ADJUNTO = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx', 'txt', 'md', 'zip', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'sql', 'json', 'xml'];
    private static $EXTENSIONES_IMAGEN = ['png', 'jpg', 'jpeg', 'gif', 'webp'];

    public static function maxBytes()
    {
        return (int) Config::get('STORAGE_MAX_BYTES', 8 * 1024 * 1024);
    }

    private static function dto(array $a)
    {
        return ['id' => (int) $a['id'], 'nombre' => $a['nombre_archivo'], 'tipoMime' => $a['tipo_mime'], 'tamanoBytes' => (int) $a['tamano_bytes'],
            'creadoEn' => Util::iso($a['creado_en']), 'subidoPor' => (int) $a['subido_por']];
    }

    // --------------------------------------------------------------- endpoints

    public static function listar($p, $u)
    {
        $rqId = (int) $p['rqId'];
        Rqs::cargar($rqId);
        Http::json(array_map([self::class, 'dto'], Db::todas(
            "SELECT * FROM adjuntos_rq WHERE rq_id = ? AND tipo = 'ADJUNTO' AND eliminado_en IS NULL ORDER BY creado_en DESC, id DESC", [$rqId]
        )));
    }

    /** Adjuntar documentos: quien puede editar el RQ (coordinador/admin, desarrollador asignado, o el analista que lo subió mientras esté Pendiente). */
    public static function subir($p, $u)
    {
        $rqId = (int) $p['rqId'];
        $adjunto = Db::transaccion(function () use ($rqId, $u) {
            $rq = Rqs::cargar($rqId);
            if (!Permisos::puedeAdjuntar($u)) {
                throw NegocioException::prohibido('Los analistas y el comercial documentan el requerimiento en la plataforma (Especificación y Notas del RQ), no con archivos adjuntos');
            }
            Permisos::exigirEditar($rq, $u);
            $a = self::guardar($rq, $u, 'ADJUNTO', self::$EXTENSIONES_ADJUNTO);
            Notificador::cambio($rq, 'ADJUNTO', $u['nombre'] . ' adjuntó ' . $a['nombre_archivo'] . ' en ' . $rq['codigo'], $u, true);
            return $a;
        });
        Http::json(self::dto($adjunto), 201);
    }

    /** Imágenes pegadas/insertadas en el editor enriquecido. */
    public static function subirImagen($p, $u)
    {
        $rqId = (int) $p['rqId'];
        $a = Db::transaccion(function () use ($rqId, $u) {
            $rq = Rqs::cargar($rqId);
            Permisos::exigirEditar($rq, $u);
            return self::guardar($rq, $u, 'IMAGEN_EDITOR', self::$EXTENSIONES_IMAGEN);
        });
        Http::json(['url' => '/api/imagenes/' . $a['clave_almacenamiento']], 201);
    }

    /** Imagen suelta (fondo, portada, páginas). Cualquier usuario autenticado. */
    public static function subirImagenSuelta($p, $u)
    {
        $a = Db::transaccion(function () use ($u) {
            return self::guardar(null, $u, 'IMAGEN_EDITOR', self::$EXTENSIONES_IMAGEN);
        });
        Http::json(['url' => '/api/imagenes/' . $a['clave_almacenamiento']], 201);
    }

    /** Imagen que pertenece a la persona (su foto de perfil): imagen sin RQ, con su propio límite de tamaño. */
    public static function guardarImagenPropia(array $actor, $maximo)
    {
        return Db::transaccion(function () use ($actor, $maximo) {
            return self::guardar(null, $actor, 'IMAGEN_EDITOR', self::$EXTENSIONES_IMAGEN, $maximo);
        });
    }

    /** Borra una imagen guardada por su dirección ("/api/imagenes/<clave>"): fila lógica y archivo. No falla si ya no existe. */
    public static function borrarImagenPorUrl($url)
    {
        if (!preg_match('#^/api/imagenes/([0-9a-f-]{36})$#', (string) $url, $m)) return;
        $a = Db::una("SELECT * FROM adjuntos_rq WHERE clave_almacenamiento = ? AND tipo = 'IMAGEN_EDITOR' AND eliminado_en IS NULL", [$m[1]]);
        if (!$a) return;
        Db::ejecutar('UPDATE adjuntos_rq SET eliminado_en = NOW(6) WHERE id = ?', [$a['id']]);
        try {
            Almacenamiento::obtener()->eliminar($a['clave_almacenamiento']);
        } catch (Throwable $e) {
            error_log('No se pudo borrar la imagen anterior: ' . $e->getMessage());
        }
    }

    public static function descargar($p, $u)
    {
        $id = (int) $p['id'];
        $a = Db::una('SELECT * FROM adjuntos_rq WHERE id = ? AND eliminado_en IS NULL', [$id]);
        if (!$a) throw NegocioException::noEncontrado('Adjunto', $id);
        self::enviar($a, 'attachment');
    }

    /** Público a propósito: <img> no envía Bearer. La clave es un UUID v4 no adivinable. */
    public static function imagen($p, $u)
    {
        $clave = $p['clave'];
        $a = Db::una("SELECT * FROM adjuntos_rq WHERE clave_almacenamiento = ? AND tipo = 'IMAGEN_EDITOR' AND eliminado_en IS NULL", [$clave]);
        if (!$a) throw NegocioException::noEncontrado('Imagen', $clave);
        self::enviar($a, 'inline');
    }

    public static function eliminar($p, $u)
    {
        $id = (int) $p['id'];
        Db::transaccion(function () use ($id, $u) {
            $a = Db::una('SELECT * FROM adjuntos_rq WHERE id = ? AND eliminado_en IS NULL FOR UPDATE', [$id]);
            if (!$a) throw NegocioException::noEncontrado('Adjunto', $id);
            if (!Permisos::gestor($u) && (int) $a['subido_por'] !== (int) $u['id']) {
                throw NegocioException::prohibido('Solo quien subió el archivo o un administrador puede eliminarlo');
            }
            Db::ejecutar('UPDATE adjuntos_rq SET eliminado_en = NOW(6) WHERE id = ?', [$id]);
            Almacenamiento::obtener()->eliminar($a['clave_almacenamiento']);
        });
        Http::sinContenido();
    }

    // ----------------------------------------------------------------- internos

    /** Valida el archivo subido, lo guarda en el almacenamiento y registra sus metadatos. */
    private static function guardar($rq, array $actor, $tipo, array $permitidas, $maximoPropio = null)
    {
        $f = $_FILES['archivo'] ?? null;
        $maximo = $maximoPropio ?? self::maxBytes();
        $grande = new NegocioException(413, 'ARCHIVO_GRANDE', 'El archivo supera el tamaño máximo permitido (' . (int) ($maximo / 1048576) . ' MB)');
        if ($f === null) {
            // post_max_size excedido: PHP descarta todo el cuerpo y no llega ningún archivo.
            if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) throw $grande;
            throw new NegocioException(400, 'ARCHIVO_REQUERIDO', 'Falta el archivo');
        }
        if ($f['error'] === UPLOAD_ERR_INI_SIZE || $f['error'] === UPLOAD_ERR_FORM_SIZE) throw $grande;
        if ($f['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($f['tmp_name'])) {
            throw NegocioException::invalido('ARCHIVO_VACIO', 'El archivo está vacío');
        }
        if ($f['size'] <= 0) throw NegocioException::invalido('ARCHIVO_VACIO', 'El archivo está vacío');
        if ($f['size'] > $maximo) throw $grande;

        $nombre = self::limpiarNombre($f['name']);
        $ext = strtolower(pathinfo($nombre, PATHINFO_EXTENSION));
        if (!in_array($ext, $permitidas, true)) throw NegocioException::invalido('EXTENSION_NO_PERMITIDA', 'Tipo de archivo no permitido: .' . $ext);

        // Los adjuntos de un RQ se ordenan por cuenta (cliente) y RQ; las imágenes del editor no llevan carpeta.
        $carpeta = null;
        if ($tipo === 'ADJUNTO' && $rq !== null) $carpeta = ($rq['cliente_nombre'] ?? 'sin-cliente') . '/' . $rq['codigo'];
        $clave = Almacenamiento::obtener()->guardar($f['tmp_name'], $carpeta, $nombre);

        // Las imágenes se sirven inline: el tipo sale de la extensión validada, nunca del cliente (evita HTML disfrazado).
        $mime = $tipo === 'IMAGEN_EDITOR' ? self::mimeDeImagen($ext) : (!empty($f['type']) ? $f['type'] : 'application/octet-stream');
        $id = Db::insertar(
            'INSERT INTO adjuntos_rq (rq_id, nombre_archivo, clave_almacenamiento, tipo_mime, tamano_bytes, tipo, subido_por) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [$rq === null ? null : $rq['id'], $nombre, $clave, mb_substr($mime, 0, 150), (int) $f['size'], $tipo, $actor['id']]
        );
        return Db::una('SELECT * FROM adjuntos_rq WHERE id = ?', [$id]);
    }

    private static function enviar(array $a, $disposicion)
    {
        $contenido = Almacenamiento::obtener()->contenido($a['clave_almacenamiento']);
        $mime = preg_match('#^[\w.+-]+/[\w.+-]+$#', $a['tipo_mime']) ? $a['tipo_mime'] : 'application/octet-stream';
        $nombre = $a['nombre_archivo'];
        $ascii = preg_replace('/[^\x20-\x7e]/', '_', str_replace(['"', '\\'], '_', $nombre));
        http_response_code(200);
        header('Content-Type: ' . $mime);
        header('Content-Disposition: ' . $disposicion . '; filename="' . $ascii . '"; filename*=UTF-8\'\'' . rawurlencode($nombre));
        header('X-Content-Type-Options: nosniff');
        header('Cache-Control: private, max-age=3600');
        header('Content-Length: ' . strlen($contenido));
        echo $contenido;
        exit;
    }

    private static function limpiarNombre($original)
    {
        $n = str_replace('\\', '/', $original === null ? 'archivo' : $original);
        $pos = strrpos($n, '/');
        if ($pos !== false) $n = substr($n, $pos + 1);
        $n = trim($n);
        if ($n === '') return 'archivo';
        return mb_strlen($n) > 255 ? mb_substr($n, -255) : $n;
    }

    private static function mimeDeImagen($ext)
    {
        switch ($ext) {
            case 'png': return 'image/png';
            case 'gif': return 'image/gif';
            case 'webp': return 'image/webp';
            default: return 'image/jpeg';
        }
    }
}
