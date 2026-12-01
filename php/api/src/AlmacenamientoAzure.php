<?php

/**
 * Azure Blob Storage por su API REST (sin SDK: así no depende de ninguna librería instalada en el servidor).
 * Contenedor PRIVADO; los archivos se ordenan como <cliente>/<RQ>/<id>-<nombre>. La clave guardada en la BD es la ruta del blob
 * (máx. 120 caracteres: por eso los tramos se recortan). Las imágenes sin carpeta (UUID) van a imagenes/<uuid>.
 */
class AlmacenamientoAzure
{
    const VERSION_API = '2020-10-02';
    const MAX_TRAMO = 30;
    const MAX_NOMBRE = 50;

    private $cuenta;
    private $clave;
    private $sufijo;
    private $esquema;
    private $contenedor;
    private $contenedorListo = false;

    public function __construct()
    {
        $cadena = (string) Config::get('AZURE_STORAGE_CONNECTION_STRING', '');
        $p = [];
        foreach (explode(';', $cadena) as $par) {
            $kv = explode('=', $par, 2);
            if (count($kv) === 2) $p[trim($kv[0])] = $kv[1]; // el valor (AccountKey) puede terminar en "=": solo se corta en el primero
        }
        if (empty($p['AccountName']) || empty($p['AccountKey'])) {
            throw new RuntimeException('STORAGE_TIPO=azure-blob requiere AZURE_STORAGE_CONNECTION_STRING (AccountName y AccountKey)');
        }
        $this->cuenta = $p['AccountName'];
        $this->clave = base64_decode($p['AccountKey'], true);
        $this->sufijo = $p['EndpointSuffix'] ?? 'core.windows.net';
        $this->esquema = $p['DefaultEndpointsProtocol'] ?? 'https';
        $this->contenedor = (string) Config::get('AZURE_STORAGE_CONTAINER', 'gestion-rq');
    }

    /** @return string clave (ruta del blob) */
    public function guardar($rutaTemporal, $carpeta, $nombre)
    {
        $id = Almacenamiento::uuid();
        if ($carpeta === null || $carpeta === '') {
            $clave = $id;
        } else {
            $prefijo = self::limpiarRuta($carpeta) . '/' . substr($id, 0, 8) . '-';
            // La clave cabe en una columna de 120 caracteres: el nombre se recorta (conservando la extensión) hasta que quepa.
            $clave = $prefijo . self::limpiarNombre($nombre, min(self::MAX_NOMBRE, 120 - strlen($prefijo)));
        }
        $this->asegurarContenedor();
        $datos = file_get_contents($rutaTemporal);
        list($estado, , $cuerpo) = $this->peticion('PUT', $this->ruta($clave), $datos, ['x-ms-blob-type' => 'BlockBlob']);
        if ($estado !== 201) throw new RuntimeException("Azure Blob rechazó la subida (HTTP $estado): " . substr((string) $cuerpo, 0, 200));
        return $clave;
    }

    public function contenido($clave)
    {
        list($estado, , $cuerpo) = $this->peticion('GET', $this->ruta($clave));
        if ($estado === 404) throw new NegocioException(404, 'NO_ENCONTRADO', 'Archivo no encontrado en el almacenamiento');
        if ($estado !== 200) throw new RuntimeException("Azure Blob no pudo leer el archivo (HTTP $estado)");
        return $cuerpo;
    }

    public function eliminar($clave)
    {
        list($estado, , $cuerpo) = $this->peticion('DELETE', $this->ruta($clave));
        if ($estado !== 202 && $estado !== 404) throw new RuntimeException("Azure Blob no pudo eliminar el archivo (HTTP $estado): " . substr((string) $cuerpo, 0, 200));
    }

    // ---------------------------------------------------------------- internos

    private function asegurarContenedor()
    {
        if ($this->contenedorListo) return;
        // 201 = creado, 409 = ya existía. Privado por defecto (sin acceso público).
        list($estado, , $cuerpo) = $this->peticion('PUT', '/' . $this->contenedor, '', [], 'restype=container');
        if ($estado !== 201 && $estado !== 409) throw new RuntimeException("No se pudo preparar el contenedor de Azure (HTTP $estado): " . substr((string) $cuerpo, 0, 200));
        $this->contenedorListo = true;
    }

    /** Una clave sin "/" es una imagen suelta (UUID): vive en la carpeta imagenes/. */
    private function ruta($clave)
    {
        $blob = strpos($clave, '/') !== false ? $clave : 'imagenes/' . $clave;
        return '/' . $this->contenedor . '/' . implode('/', array_map('rawurlencode', explode('/', $blob)));
    }

    /** @return array [estado, cabeceras, cuerpo] */
    private function peticion($metodo, $ruta, $datos = '', array $extra = [], $consulta = '')
    {
        $fecha = gmdate('D, d M Y H:i:s') . ' GMT';
        $cabeceras = array_merge(['x-ms-date' => $fecha, 'x-ms-version' => self::VERSION_API], $extra);
        $largo = (string) strlen((string) $datos);
        if ($largo === '0') $largo = '';

        ksort($cabeceras);
        $canonicas = '';
        foreach ($cabeceras as $k => $v) $canonicas .= strtolower($k) . ':' . trim($v) . "\n";
        $recurso = '/' . $this->cuenta . $ruta;
        if ($consulta !== '') {
            $kv = explode('=', $consulta, 2);
            $recurso .= "\n" . strtolower($kv[0]) . ':' . ($kv[1] ?? '');
        }
        $firmar = $metodo . "\n\n\n" . $largo . "\n\n\n\n\n\n\n\n\n" . $canonicas . $recurso;
        $firma = base64_encode(hash_hmac('sha256', $firmar, $this->clave, true));

        $url = $this->esquema . '://' . $this->cuenta . '.blob.' . $this->sufijo . $ruta . ($consulta !== '' ? '?' . $consulta : '');
        // "Content-Type:" vacío evita que curl añada el suyo, que cambiaría lo que se firmó.
        $h = ['Authorization: SharedKey ' . $this->cuenta . ':' . $firma, 'Content-Length: ' . strlen((string) $datos), 'Content-Type:', 'Expect:'];
        foreach ($cabeceras as $k => $v) $h[] = "$k: $v";

        $ch = curl_init($url);
        $recibidas = [];
        curl_setopt_array($ch, [
            CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $h,
            CURLOPT_TIMEOUT => 60, CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_HEADERFUNCTION => function ($c, $linea) use (&$recibidas) {
                $partes = explode(':', $linea, 2);
                if (count($partes) === 2) $recibidas[strtolower(trim($partes[0]))] = trim($partes[1]);
                return strlen($linea);
            },
        ]);
        if ($metodo === 'PUT') curl_setopt($ch, CURLOPT_POSTFIELDS, (string) $datos);
        $cuerpo = curl_exec($ch);
        if ($cuerpo === false) {
            $err = curl_error($ch);
            curl_close($ch);
            throw new RuntimeException('No se pudo contactar con Azure Blob: ' . $err);
        }
        $estado = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        return [$estado, $recibidas, $cuerpo];
    }

    private static function limpiarRuta($carpeta)
    {
        $tramos = [];
        foreach (explode('/', $carpeta) as $t) {
            $t = self::simplificar($t);
            if ($t !== '') $tramos[] = mb_substr($t, 0, self::MAX_TRAMO);
        }
        return $tramos ? implode('/', $tramos) : 'sin-clasificar';
    }

    /** Conserva la extensión al recortar. */
    private static function limpiarNombre($nombre, $max)
    {
        $n = self::simplificar($nombre === null ? 'archivo' : $nombre);
        if ($n === '') $n = 'archivo';
        if (strlen($n) <= $max) return $n;
        $punto = strrpos($n, '.');
        $ext = ($punto !== false && $punto > 0 && strlen($n) - $punto <= 8) ? substr($n, $punto) : '';
        return substr($n, 0, max(1, $max - strlen($ext))) . $ext;
    }

    /** Sin tildes ni caracteres raros: solo letras, números, punto, guion y guion bajo. */
    private static function simplificar($texto)
    {
        $t = trim((string) $texto);
        if (class_exists('Normalizer')) {
            $t = preg_replace('/\p{M}+/u', '', Normalizer::normalize($t, Normalizer::FORM_D));
        } else {
            $t = strtr($t, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ñ' => 'n', 'ü' => 'u',
                'Á' => 'A', 'É' => 'E', 'Í' => 'I', 'Ó' => 'O', 'Ú' => 'U', 'Ñ' => 'N', 'Ü' => 'U']);
        }
        return preg_replace('/^-+|-+$/', '', preg_replace('/[^A-Za-z0-9._-]+/', '-', $t));
    }
}
