<?php

/** Clientes y herramientas: lectura para todos; alta/edición para ADMIN, ANALISTA y COMERCIAL. */
class Catalogos
{
    private static function dto(array $f)
    {
        return ['id' => (int) $f['id'], 'nombre' => $f['nombre'], 'activo' => Util::bool($f['activo'])];
    }

    private static function listar($tabla, $soloActivos)
    {
        Http::json(array_map([self::class, 'dto'],
            Db::todas("SELECT id, nombre, activo FROM $tabla " . ($soloActivos ? 'WHERE activo = 1 ' : '') . 'ORDER BY nombre ASC')));
    }

    private static function crear($tabla, $que, $codigoDup, $msgDup)
    {
        $b = Http::cuerpo();
        (new Validar($b))->texto('nombre', true)->ok();
        $nombre = trim($b->nombre);
        if (Db::una("SELECT id FROM $tabla WHERE LOWER(nombre) = ?", [mb_strtolower($nombre)])) {
            throw NegocioException::conflicto($codigoDup, $msgDup);
        }
        $id = Db::insertar("INSERT INTO $tabla (nombre) VALUES (?)", [$nombre]);
        Http::json(self::dto(Db::una("SELECT id, nombre, activo FROM $tabla WHERE id = ?", [$id])), 201);
    }

    private static function editar($tabla, $que, $id)
    {
        $b = Http::cuerpo();
        (new Validar($b))->texto('nombre', true)->ok();
        $fila = Db::una("SELECT id, nombre, activo FROM $tabla WHERE id = ?", [$id]);
        if (!$fila) throw NegocioException::noEncontrado($que, $id);
        $activo = isset($b->activo) ? ($b->activo ? 1 : 0) : (int) $fila['activo'];
        Db::ejecutar("UPDATE $tabla SET nombre = ?, activo = ? WHERE id = ?", [trim($b->nombre), $activo, $id]);
        Http::json(self::dto(Db::una("SELECT id, nombre, activo FROM $tabla WHERE id = ?", [$id])));
    }

    public static function clientes($p, $u) { self::listar('clientes', Http::consultaBool('soloActivos', true)); }

    public static function crearCliente($p, $u) { self::crear('clientes', 'Cliente', 'CLIENTE_DUPLICADO', 'Ya existe un cliente con ese nombre'); }

    public static function editarCliente($p, $u) { self::editar('clientes', 'Cliente', (int) $p['id']); }

    public static function herramientas($p, $u) { self::listar('herramientas', Http::consultaBool('soloActivas', true)); }

    public static function crearHerramienta($p, $u) { self::crear('herramientas', 'Herramienta', 'HERRAMIENTA_DUPLICADA', 'Ya existe una herramienta con ese nombre'); }

    public static function editarHerramienta($p, $u) { self::editar('herramientas', 'Herramienta', (int) $p['id']); }
}
