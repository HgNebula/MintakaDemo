<?php

/** Guarda los archivos en una carpeta del servidor (desarrollo). Con Azure Blob configurado no se usa. */
class AlmacenamientoLocal
{
    private $raiz;

    public function __construct()
    {
        $r = Config::get('STORAGE_ROOT', __DIR__ . '/../../storage');
        if (!is_dir($r)) @mkdir($r, 0775, true);
        $this->raiz = rtrim($r, '/\\');
    }

    /** @return string clave opaca (UUID) */
    public function guardar($rutaTemporal, $carpeta, $nombre)
    {
        $clave = Almacenamiento::uuid();
        if (!@copy($rutaTemporal, $this->ruta($clave))) throw new RuntimeException('No se pudo guardar el archivo');
        return $clave;
    }

    public function contenido($clave)
    {
        $r = $this->ruta($clave);
        if (!is_file($r)) throw new NegocioException(404, 'NO_ENCONTRADO', 'Archivo no encontrado en el almacenamiento');
        return file_get_contents($r);
    }

    public function eliminar($clave)
    {
        $r = $this->ruta($clave);
        if (is_file($r)) @unlink($r);
    }

    /** Las claves locales son UUID; se valida para impedir path traversal. */
    private function ruta($clave)
    {
        if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $clave)) {
            throw new InvalidArgumentException('Clave de almacenamiento inválida');
        }
        return $this->raiz . DIRECTORY_SEPARATOR . $clave;
    }
}
