<?php

/**
 * Foto de perfil de cada persona. Cada quien cambia la suya; se ve en todas partes donde aparece la persona (tabla, Kanban, indicadores,
 * quién está conectado, comentarios…). La imagen se guarda en el almacenamiento configurado (STORAGE_TIPO: disco del servidor o Azure Blob;
 * ver php/README.md) y aquí solo se guarda su dirección. El navegador la reduce antes de enviarla (unos 20-40 KB).
 * La tabla se crea sola la primera vez (como `presencia`): no hace falta ninguna migración.
 */
class Fotos
{
    const MAX_BYTES = 2 * 1024 * 1024;

    private static function crearTabla()
    {
        Db::ejecutar('CREATE TABLE IF NOT EXISTS usuario_fotos (
            usuario_id BIGINT NOT NULL PRIMARY KEY,
            url VARCHAR(200) NOT NULL,
            actualizado_en DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
            CONSTRAINT fk_foto_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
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

    /** GET /api/usuarios/fotos → { "fotos": { "<usuarioId>": "/api/imagenes/<clave>", … } } solo de quienes tienen foto. */
    public static function mapa($p, $u)
    {
        $filas = self::conTabla(function () {
            return Db::todas('SELECT f.usuario_id, f.url FROM usuario_fotos f JOIN usuarios u ON u.id = f.usuario_id WHERE u.activo = 1');
        });
        $fotos = [];
        foreach ($filas as $f) $fotos[(string) (int) $f['usuario_id']] = $f['url'];
        Http::json(['fotos' => (object) $fotos]);
    }

    /** POST /api/usuarios/yo/foto (multipart, campo «archivo»): cambia MI foto; la anterior se borra del almacenamiento. */
    public static function cambiar($p, $u)
    {
        $nueva = Adjuntos::guardarImagenPropia($u, self::MAX_BYTES);
        $url = '/api/imagenes/' . $nueva['clave_almacenamiento'];
        $anterior = self::conTabla(function () use ($u, $url) {
            $a = Db::valor('SELECT url FROM usuario_fotos WHERE usuario_id = ?', [$u['id']]);
            Db::ejecutar('INSERT INTO usuario_fotos (usuario_id, url) VALUES (?, ?) ON DUPLICATE KEY UPDATE url = VALUES(url), actualizado_en = CURRENT_TIMESTAMP(6)', [$u['id'], $url]);
            return $a;
        });
        if ($anterior) Adjuntos::borrarImagenPorUrl($anterior);
        Http::json(['url' => $url], 201);
    }

    /** DELETE /api/usuarios/yo/foto: vuelve a las iniciales. */
    public static function quitar($p, $u)
    {
        $anterior = self::conTabla(function () use ($u) {
            $a = Db::valor('SELECT url FROM usuario_fotos WHERE usuario_id = ?', [$u['id']]);
            Db::ejecutar('DELETE FROM usuario_fotos WHERE usuario_id = ?', [$u['id']]);
            return $a;
        });
        if ($anterior) Adjuntos::borrarImagenPorUrl($anterior);
        Http::sinContenido();
    }
}
