<?php

/** Fábrica del almacenamiento de binarios: disco local (desarrollo) o Azure Blob Storage (STORAGE_TIPO=azure-blob). */
class Almacenamiento
{
    private static $instancia = null;

    public static function obtener()
    {
        if (self::$instancia === null) {
            self::$instancia = Config::get('STORAGE_TIPO', 'local') === 'azure-blob' ? new AlmacenamientoAzure() : new AlmacenamientoLocal();
        }
        return self::$instancia;
    }

    public static function uuid()
    {
        $b = random_bytes(16);
        $b[6] = chr((ord($b[6]) & 0x0f) | 0x40);
        $b[8] = chr((ord($b[8]) & 0x3f) | 0x80);
        return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($b), 4));
    }
}
