<?php

/**
 * Presencia: quién está en la plataforma, en qué pantalla, y dónde tiene el cursor en el Kanban.
 *
 * Un hosting PHP no sostiene conexiones permanentes (WebSockets), así que cada navegador envía su estado y recibe el de los demás
 * en la misma petición, cada ~1-8 s según haya o no más gente en su pantalla.
 *
 * El estado vive en la tabla `presencia` (una fila por persona, se crea sola la primera vez). Antes era un archivo en la carpeta
 * temporal, pero un App Service con más de una instancia (o un /tmp que no se comparte entre procesos) hace que cada persona
 * escriba en un sitio distinto y nadie vea a nadie. La base de datos la ven todas las instancias. Con PRESENCIA=false se apaga.
 */
class Presencia
{
    const TTL = 20;      // segundos que cuenta una presencia sin renovarse
    const BORRAR = 300;  // segundos tras los que se elimina la fila
    const MAX = 60;
    private static $VISTAS = ['rqs:tabla', 'rqs:kanban', 'rqs:calendario', 'rqs:cronograma', 'docs', 'admin', 'otra'];

    private static function numero($v)
    {
        return (is_int($v) || is_float($v)) && is_finite((float) $v) ? max(-100000.0, min(100000.0, (float) $v)) : null;
    }

    /** Crea la tabla si aún no existe (el usuario de la base ya puede crear tablas: así no hace falta otra migración a mano). */
    public static function crearTabla()
    {
        Db::ejecutar('CREATE TABLE IF NOT EXISTS presencia (
            usuario_id BIGINT NOT NULL PRIMARY KEY,
            nombre VARCHAR(80) NOT NULL,
            vista VARCHAR(20) NOT NULL,
            x DOUBLE NULL,
            y DOUBLE NULL,
            arrastrando VARCHAR(12) NULL,
            actualizado DATETIME(3) NOT NULL,
            INDEX ix_presencia_actualizado (actualizado)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
    }

    /** Ejecuta $fn; si la tabla no existe todavía, la crea y reintenta una vez. */
    private static function conTabla(callable $fn)
    {
        try {
            return $fn();
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) !== 1146) throw $e;
            self::crearTabla();
            return $fn();
        }
    }

    public static function actualizar($p, $u)
    {
        $yo = Auth::ligera();
        if ($yo === null) Http::sinContenido(401);
        if (!Config::bool('PRESENCIA', true)) Http::json(['activo' => false, 'presentes' => []]);

        $b = Http::cuerpo();
        $id = (int) $yo['id'];
        if (($b->vista ?? null) === 'fuera') { // el navegador avisa que se va (cerrar sesión)
            self::conTabla(function () use ($id) { Db::ejecutar('DELETE FROM presencia WHERE usuario_id = ?', [$id]); });
            Http::json(['activo' => true, 'presentes' => []]);
        }

        $vista = in_array($b->vista ?? null, self::$VISTAS, true) ? $b->vista : 'otra';
        // El cursor se conserva (COALESCE) si esta petición no trae uno nuevo.
        $x = $y = null;
        if (isset($b->cursor) && is_object($b->cursor)) {
            $nx = self::numero($b->cursor->x ?? null);
            $ny = self::numero($b->cursor->y ?? null);
            if ($nx !== null && $ny !== null) { $x = $nx; $y = $ny; }
        }
        $arrastrando = isset($b->arrastrando) && is_string($b->arrastrando) && preg_match('/^RQEC\d{7}$/', $b->arrastrando) ? $b->arrastrando : null;
        $nombre = mb_substr((string) $yo['nombre'], 0, 80);

        $otros = self::conTabla(function () use ($id, $nombre, $vista, $x, $y, $arrastrando) {
            Db::ejecutar(
                'INSERT INTO presencia (usuario_id, nombre, vista, x, y, arrastrando, actualizado) VALUES (?, ?, ?, ?, ?, ?, NOW(3))
                 ON DUPLICATE KEY UPDATE nombre = VALUES(nombre), vista = VALUES(vista), x = COALESCE(?, x), y = COALESCE(?, y),
                 arrastrando = VALUES(arrastrando), actualizado = NOW(3)',
                [$id, $nombre, $vista, $x, $y, $arrastrando, $x, $y]
            );
            if (mt_rand(1, 40) === 1) Db::ejecutar('DELETE FROM presencia WHERE actualizado < NOW(3) - INTERVAL ' . self::BORRAR . ' SECOND');
            return Db::todas(
                'SELECT usuario_id, nombre, vista, x, y, arrastrando, TIMESTAMPDIFF(MICROSECOND, actualizado, NOW(3)) / 1000000 AS edad
                 FROM presencia WHERE usuario_id <> ? AND actualizado > NOW(3) - INTERVAL ' . self::TTL . ' SECOND ORDER BY usuario_id LIMIT ' . self::MAX,
                [$id]
            );
        });

        $res = [];
        foreach ($otros as $d) {
            $res[] = ['usuarioId' => (int) $d['usuario_id'], 'nombre' => $d['nombre'], 'vista' => $d['vista'],
                'x' => $d['x'] !== null ? (float) $d['x'] : null, 'y' => $d['y'] !== null ? (float) $d['y'] : null,
                'arrastrando' => $d['arrastrando'], 'edad' => round((float) $d['edad'], 1)];
        }
        Http::json(['activo' => true, 'presentes' => $res]);
    }
}
