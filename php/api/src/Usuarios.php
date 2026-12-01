<?php

/** Usuarios y roles: consultas compartidas y endpoints de /api/usuarios y /api/preferencias. */
class Usuarios
{
    /** Añade los roles (ordenados) a una lista de filas de usuarios y los convierte a UsuarioDto. */
    public static function dtos(array $filas)
    {
        if (!$filas) return [];
        $ids = array_column($filas, 'id');
        $roles = self::rolesDe($ids);
        $res = [];
        foreach ($filas as $u) {
            $res[] = [
                'id' => (int) $u['id'],
                'correo' => $u['correo'],
                'nombre' => $u['nombre'],
                'activo' => Util::bool($u['activo']),
                'conClave' => !empty($u['password_hash']), // nunca se envía el hash, solo si existe
                'roles' => $roles[(int) $u['id']] ?? [],
            ];
        }
        return $res;
    }

    /** @return array id usuario => [códigos de rol ordenados] */
    public static function rolesDe(array $ids)
    {
        $res = [];
        if (!$ids) return $res;
        $filas = Db::todas(
            'SELECT ur.usuario_id, r.codigo FROM usuario_roles ur JOIN roles r ON r.id = ur.rol_id WHERE ur.usuario_id IN (' . Db::marcas($ids) . ') ORDER BY r.codigo',
            array_values($ids)
        );
        foreach ($filas as $f) $res[(int) $f['usuario_id']][] = $f['codigo'];
        return $res;
    }

    public static function porId($id)
    {
        return Db::una('SELECT * FROM usuarios WHERE id = ?', [$id]);
    }

    public static function dtoPorId($id)
    {
        $u = self::porId($id);
        return $u ? self::dtos([$u])[0] : null;
    }

    /** Ids de los administradores activos (reciben los avisos de solicitudes de eliminación). */
    public static function idsPorRol($codigo)
    {
        return array_map('intval', array_column(Db::todas(
            'SELECT DISTINCT u.id FROM usuarios u JOIN usuario_roles ur ON ur.usuario_id = u.id JOIN roles r ON r.id = ur.rol_id WHERE r.codigo = ? AND u.activo = 1',
            [$codigo]
        ), 'id'));
    }

    /** Valida que existan todos los códigos de rol y devuelve sus ids. */
    private static function resolverRoles($codigos)
    {
        $codigos = array_values(array_unique((array) $codigos));
        if (!$codigos) throw NegocioException::invalido('ROL_REQUERIDO', 'El usuario debe tener al menos un rol');
        $filas = Db::todas('SELECT id, codigo FROM roles WHERE codigo IN (' . Db::marcas($codigos) . ')', $codigos);
        if (count($filas) !== count($codigos)) throw NegocioException::invalido('ROL_INVALIDO', 'Alguno de los roles no existe');
        return array_map('intval', array_column($filas, 'id'));
    }

    private static function asignarRoles($usuarioId, array $rolIds)
    {
        Db::ejecutar('DELETE FROM usuario_roles WHERE usuario_id = ?', [$usuarioId]);
        foreach ($rolIds as $rid) {
            Db::ejecutar('INSERT INTO usuario_roles (usuario_id, rol_id) VALUES (?, ?)', [$usuarioId, $rid]);
        }
    }

    /** Solo un administrador puede dar el rol ADMIN. */
    private static function exigirPuedeDarRoles(array $actor, $roles)
    {
        if (!Auth::esAdmin($actor) && in_array('ADMIN', (array) $roles, true)) {
            throw NegocioException::prohibido('Solo un administrador puede dar el rol Administrador');
        }
    }

    // ---------------------------------------------------------------- endpoints

    public static function listar($p, $u)
    {
        $soloActivos = Http::consultaBool('soloActivos', true);
        $filas = Db::todas('SELECT * FROM usuarios ' . ($soloActivos ? 'WHERE activo = 1 ' : '') . 'ORDER BY nombre ASC');
        Http::json(self::dtos($filas));
    }

    public static function codigosRol($p, $u)
    {
        Http::json(array_column(Db::todas('SELECT codigo FROM roles ORDER BY codigo'), 'codigo'));
    }

    public static function crear($p, $u)
    {
        $b = Http::cuerpo();
        // 'correo' es el nombre de usuario con el que entra la persona (puede ser un correo o no).
        (new Validar($b))->texto('correo', true)->usuario('correo')->texto('nombre', true, 120)->lista('roles', true, true)->ok();
        self::exigirPuedeDarRoles($u, $b->roles);
        $correo = Util::usuario($b->correo);
        if (Db::una('SELECT id FROM usuarios WHERE LOWER(correo) = ?', [$correo])) {
            throw NegocioException::conflicto('USUARIO_DUPLICADO', 'Ya existe un usuario con ese nombre de usuario');
        }
        $clave = isset($b->clave) && is_string($b->clave) && $b->clave !== '' ? $b->clave : null;
        if ($clave !== null) self::validarClave($clave); // antes de crear nada: si es inválida no queda un usuario a medias
        $rolIds = self::resolverRoles($b->roles);
        $id = Db::transaccion(function () use ($correo, $b, $rolIds) {
            $id = Db::insertar('INSERT INTO usuarios (correo, nombre) VALUES (?, ?)', [$correo, trim($b->nombre)]);
            self::asignarRoles($id, $rolIds);
            return $id;
        });
        if ($clave !== null) self::guardarClave($id, $clave);
        Http::json(self::dtoPorId($id), 201);
    }

    public static function actualizar($p, $u)
    {
        $id = (int) $p['id'];
        $usuario = self::porId($id);
        if (!$usuario) throw NegocioException::noEncontrado('Usuario', $id);
        $b = Http::cuerpo();
        // El coordinador gestiona usuarios, pero nunca toca a un administrador ni da ese rol.
        if (!Auth::esAdmin($u) && in_array('ADMIN', self::rolesDe([(int) $id])[(int) $id] ?? [], true)) {
            throw NegocioException::prohibido('Solo un administrador puede modificar a otro administrador');
        }
        if (isset($b->roles)) self::exigirPuedeDarRoles($u, $b->roles);
        $nombre = isset($b->nombre) && is_string($b->nombre) && trim($b->nombre) !== '' ? mb_substr(trim($b->nombre), 0, 120) : $usuario['nombre'];
        $correo = $usuario['correo'];
        if (isset($b->correo) && is_string($b->correo) && Util::usuario($b->correo) !== mb_strtolower($usuario['correo'])) {
            (new Validar($b))->usuario('correo')->ok();
            $correo = Util::usuario($b->correo);
            if (Db::una('SELECT id FROM usuarios WHERE LOWER(correo) = ? AND id <> ?', [$correo, $id])) {
                throw NegocioException::conflicto('USUARIO_DUPLICADO', 'Ya existe un usuario con ese nombre de usuario');
            }
        }
        $activo = isset($b->activo) ? ($b->activo ? 1 : 0) : (int) $usuario['activo'];
        $rolIds = isset($b->roles) ? self::resolverRoles($b->roles) : null;
        Db::transaccion(function () use ($id, $nombre, $correo, $activo, $rolIds) {
            Db::ejecutar('UPDATE usuarios SET nombre = ?, correo = ?, activo = ? WHERE id = ?', [$nombre, $correo, $activo, $id]);
            if ($rolIds !== null) self::asignarRoles($id, $rolIds);
        });
        Http::json(self::dtoPorId($id));
    }

    /**
     * Elimina un usuario SOLO si no dejó huella (RQs creados o asignados, comentarios, historial, adjuntos…): la base lo impide con
     * sus claves foráneas y entonces se responde 409 sugiriendo desactivarlo, que conserva el historial y le cierra el acceso igual.
     */
    public static function eliminar($p, $u)
    {
        $id = (int) $p['id'];
        $usuario = self::porId($id);
        if (!$usuario) throw NegocioException::noEncontrado('Usuario', $id);
        if ($id === (int) $u['id']) throw NegocioException::conflicto('NO_TE_ELIMINES', 'No puedes eliminar tu propio usuario');
        if (!Auth::esAdmin($u) && in_array('ADMIN', self::rolesDe([$id])[$id] ?? [], true)) {
            throw NegocioException::prohibido('Solo un administrador puede eliminar a otro administrador');
        }
        try {
            Db::transaccion(function () use ($id) {
                Db::ejecutar('DELETE FROM usuario_roles WHERE usuario_id = ?', [$id]);
                try { Db::ejecutar('DELETE FROM presencia WHERE usuario_id = ?', [$id]); } catch (PDOException $e) { /* la tabla puede no existir aún */ }
                Db::ejecutar('DELETE FROM usuarios WHERE id = ?', [$id]);
            });
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1451) { // la base lo impide: tiene historial
                throw NegocioException::conflicto('USUARIO_CON_HISTORIAL',
                    'No se puede eliminar a ' . $usuario['nombre'] . ' porque ya tiene actividad (RQs, comentarios o historial). Desactívalo: no podrá entrar y se conserva el historial.');
            }
            throw $e;
        }
        Http::sinContenido();
    }

    // ---------------------------------------------------------------- contraseñas

    /** Valida y guarda una contraseña personal (solo el hash bcrypt). */
    private static function validarClave($clave)
    {
        if (strlen($clave) < 6) throw NegocioException::invalido('CLAVE_DEBIL', 'La contraseña debe tener al menos 6 caracteres');
        if (strlen($clave) > 72) throw NegocioException::invalido('CLAVE_LARGA', 'La contraseña no puede superar 72 caracteres');
    }

    public static function guardarClave($usuarioId, $clave)
    {
        self::validarClave($clave);
        try {
            Db::ejecutar('UPDATE usuarios SET password_hash = ?, password_cambiada_en = NOW(6) WHERE id = ?', [password_hash($clave, PASSWORD_DEFAULT), $usuarioId]);
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1054) throw new NegocioException(503, 'MIGRACION_PENDIENTE', 'Falta ejecutar la migración V9 (contraseñas) en la base de datos.');
            throw $e;
        }
    }

    /** El coordinador gestiona contraseñas, pero nunca las de un administrador. */
    private static function exigirPuedeTocarClave(array $actor, $id)
    {
        if (!self::porId($id)) throw NegocioException::noEncontrado('Usuario', $id);
        if (!Auth::esAdmin($actor) && in_array('ADMIN', self::rolesDe([$id])[$id] ?? [], true)) {
            throw NegocioException::prohibido('Solo un administrador puede cambiar la contraseña de otro administrador');
        }
    }

    public static function establecerClave($p, $u)
    {
        $id = (int) $p['id'];
        self::exigirPuedeTocarClave($u, $id);
        $b = Http::cuerpo();
        (new Validar($b))->texto('clave', true, 200)->ok();
        self::guardarClave($id, (string) $b->clave);
        Http::json(self::dtoPorId($id));
    }

    /** Quita la contraseña personal: la cuenta vuelve a entrar solo con Microsoft 365 o con el código compartido. */
    public static function quitarClave($p, $u)
    {
        $id = (int) $p['id'];
        self::exigirPuedeTocarClave($u, $id);
        try {
            Db::ejecutar('UPDATE usuarios SET password_hash = NULL, password_cambiada_en = NULL WHERE id = ?', [$id]);
        } catch (PDOException $e) {
            if ((int) ($e->errorInfo[1] ?? 0) === 1054) throw new NegocioException(503, 'MIGRACION_PENDIENTE', 'Falta ejecutar la migración V9 (contraseñas) en la base de datos.');
            throw $e;
        }
        Http::json(self::dtoPorId($id));
    }

    // ------------------------------------------------------------- preferencias

    public static function fondo($p, $u)
    {
        $f = Db::valor('SELECT fondo FROM usuarios WHERE id = ?', [$u['id']]);
        Http::json(['fondo' => $f]);
    }

    public static function cambiarFondo($p, $u)
    {
        $b = Http::cuerpo();
        $fondo = Util::textoONulo($b->fondo ?? null);
        // color:#RRGGBB | grad:clave | img:/api/imagenes/uuid — no se aceptan URLs externas arbitrarias.
        $valido = '/^(color:#[0-9A-Fa-f]{6}|grad:[a-z0-9-]{1,30}|img:\/api\/imagenes\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/';
        if ($fondo !== null && !preg_match($valido, $fondo)) throw NegocioException::invalido('FONDO_INVALIDO', 'Fondo no válido');
        Db::ejecutar('UPDATE usuarios SET fondo = ? WHERE id = ?', [$fondo, $u['id']]);
        Http::json(['fondo' => $fondo]);
    }
}
