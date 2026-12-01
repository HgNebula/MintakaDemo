<?php

/**
 * Datos de la solicitud de un RQ que vienen de Smartsheet: «Dirección» y el correo de quien lo pidió.
 * («Solicitado por» no se guarda aquí: es el creador del RQ, requerimientos.creado_por.)
 * La tabla se crea sola (rq_solicitud), igual que presencia o usuario_fotos: no hace falta migración.
 */
class Solicitud
{
    /** Crea la tabla si falta. Llamar ANTES de abrir una transacción: el CREATE TABLE confirma la transacción en curso. */
    public static function asegurar()
    {
        Db::ejecutar('CREATE TABLE IF NOT EXISTS rq_solicitud (
            rq_id BIGINT NOT NULL PRIMARY KEY,
            direccion VARCHAR(200) NULL,
            solicitante_correo VARCHAR(200) NULL,
            CONSTRAINT fk_solicitud_rq FOREIGN KEY (rq_id) REFERENCES requerimientos (id) ON DELETE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    }

    private static function conTabla(callable $fn)
    {
        try {
            return $fn();
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) !== 1146) throw $e;
            self::asegurar();
            return $fn();
        }
    }

    /** [rq_id => ['direccion' => …, 'correo' => …]] de los RQs pedidos. */
    public static function de(array $ids)
    {
        if (!$ids) return [];
        $in = Db::marcas($ids);
        $filas = self::conTabla(function () use ($in, $ids) {
            return Db::todas("SELECT rq_id, direccion, solicitante_correo FROM rq_solicitud WHERE rq_id IN ($in)", $ids);
        });
        $r = [];
        foreach ($filas as $f) $r[(int) $f['rq_id']] = ['direccion' => $f['direccion'], 'correo' => $f['solicitante_correo']];
        return $r;
    }

    /** Guarda (o corrige) los datos; lo que venga vacío no borra lo que ya había. */
    public static function guardar($rqId, $direccion, $correo)
    {
        $direccion = trim((string) $direccion); $correo = trim((string) $correo);
        if ($direccion === '' && $correo === '') return;
        self::conTabla(function () use ($rqId, $direccion, $correo) {
            Db::ejecutar('INSERT INTO rq_solicitud (rq_id, direccion, solicitante_correo) VALUES (?, ?, ?)
                          ON DUPLICATE KEY UPDATE direccion = COALESCE(VALUES(direccion), direccion), solicitante_correo = COALESCE(VALUES(solicitante_correo), solicitante_correo)',
                [$rqId, $direccion === '' ? null : mb_substr($direccion, 0, 200), $correo === '' ? null : mb_substr(mb_strtolower($correo), 0, 200)]);
        });
    }
}
