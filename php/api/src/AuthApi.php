<?php

/** Endpoints de /api/auth: qué métodos de acceso hay, login (desarrollo / Microsoft) y "quién soy". */
class AuthApi
{
    /** El login sin Microsoft solo existe si se pide y, si Microsoft está configurado, se desactiva solo. */
    private static function devActivo()
    {
        return Config::bool('DEV_LOGIN', false) && !Microsoft::habilitado();
    }

    /**
     * Login tradicional: correo + contraseña. Convive con Microsoft 365 (se apaga solo con LOGIN_TRADICIONAL=false).
     *  - Quien tiene contraseña PERSONAL (la pone un administrador/coordinador) entra con ella.
     *  - Quien aún no la tiene entra con el código compartido ACCESO_PILOTO_CLAVE, si está configurado: NO verifica que el correo
     *    sea de quien lo escribe, solo que conoce el código. Al asignarle una contraseña personal, el código deja de servir para esa cuenta.
     */
    private static function loginTradicionalActivo()
    {
        return Config::bool('LOGIN_TRADICIONAL', true);
    }

    public static function config($p, $u)
    {
        $ms = Microsoft::habilitado();
        $dev = self::devActivo();
        Http::json([
            'microsoft' => $ms,
            'dev' => $dev,
            'piloto' => self::loginTradicionalActivo(),
            'tenantId' => $ms ? (string) Config::get('AZURE_TENANT_ID') : null,
            'clientId' => $ms ? (string) Config::get('AZURE_CLIENT_ID') : null,
            // DEV_CORREOS (opcional, separados por coma) cambia los botones de acceso rápido; lo usa la demo en vivo.
            'correosDev' => $dev ? (Config::lista('DEV_CORREOS') ?: ['admin@dev.local', 'analista@dev.local', 'dev@dev.local', 'qa@dev.local']) : [],
        ]);
    }

    public static function devLogin($p, $u)
    {
        $b = Http::cuerpo();
        (new Validar($b))->texto('correo', true)->ok();
        if (!self::devActivo()) throw new NegocioException(404, 'NO_DISPONIBLE', 'Login de desarrollo deshabilitado');
        $usuario = Db::una('SELECT * FROM usuarios WHERE LOWER(correo) = ?', [Util::usuario($b->correo)]);
        if (!$usuario) throw new NegocioException(401, 'CREDENCIALES', 'Usuario no registrado');
        Http::json(self::abrirSesion($usuario));
    }

    public static function piloto($p, $u)
    {
        $b = Http::cuerpo();
        (new Validar($b))->texto('correo', true, 190)->usuario('correo')->texto('clave', true, 200)->ok();
        if (!self::loginTradicionalActivo()) throw new NegocioException(404, 'NO_DISPONIBLE', 'El acceso con contraseña no está habilitado');
        $correo = Util::usuario($b->correo);

        // Freno a la fuerza bruta: por IP y por correo (8 fallos en 15 min bloquean).
        $claveIp = 'ip:' . Http::ipCliente();
        $claveCorreo = 'correo:' . $correo;
        self::limitarIntentos($claveIp, false);
        self::limitarIntentos($claveCorreo, false);

        $usuario = Db::una('SELECT * FROM usuarios WHERE LOWER(correo) = ?', [$correo]);
        $hash = $usuario['password_hash'] ?? null; // la columna existe tras la migración V9; sin ella simplemente no hay contraseñas personales
        $compartido = (string) Config::get('ACCESO_PILOTO_CLAVE', '');
        if ($hash) {
            $ok = password_verify((string) $b->clave, $hash);
        } elseif (strlen($compartido) >= 8) {
            $ok = hash_equals($compartido, (string) $b->clave);
        } else {
            password_hash((string) $b->clave, PASSWORD_DEFAULT); // mismo tiempo de respuesta aunque el usuario no exista
            $ok = false;
        }
        if (!$ok) {
            self::limitarIntentos($claveIp, true);
            self::limitarIntentos($claveCorreo, true);
            usleep(400000);
            throw new NegocioException(401, 'CREDENCIALES', 'Usuario o contraseña incorrectos');
        }

        if (!$usuario) {
            $local = explode('@', $correo)[0]; // $correo es el nombre de usuario (puede ser un correo o no)
            $nombre = mb_convert_case(trim(preg_replace('/[._-]+/', ' ', $local)), MB_CASE_TITLE);
            $usuario = self::aprovisionar(['correo' => $correo, 'nombre' => $nombre !== '' ? $nombre : $correo, 'oid' => null]);
        }
        self::asegurarAdminInicial($usuario);
        Http::json(self::abrirSesion($usuario));
    }

    /** Freno a la fuerza bruta: 8 fallos en 15 minutos con la misma clave (IP o correo) bloquean ese acceso. */
    private static function limitarIntentos($clave, $falloNuevo)
    {
        $ruta = sys_get_temp_dir() . '/mintaka_piloto_' . md5($clave) . '.json';
        $ahora = time();
        $d = is_file($ruta) ? json_decode((string) @file_get_contents($ruta), true) : null;
        if (!is_array($d) || $ahora - ($d['desde'] ?? 0) > 900) $d = ['desde' => $ahora, 'n' => 0];
        if ($falloNuevo) {
            $d['n']++;
            @file_put_contents($ruta, json_encode($d), LOCK_EX);
        } elseif ($d['n'] >= 8) {
            $falta = max(1, ((int) $d['desde'] + 900) - $ahora);
            $texto = $falta >= 60 ? floor($falta / 60) . ' min ' . ($falta % 60) . ' s' : $falta . ' s';
            // «segundos» permite al navegador mostrar una cuenta regresiva
            throw new NegocioException(429, 'DEMASIADOS_INTENTOS', 'Demasiados intentos fallidos. Vuelve a intentarlo en ' . $texto . '.', ['segundos' => (string) $falta]);
        }
    }

    public static function microsoft($p, $u)
    {
        $b = Http::cuerpo();
        (new Validar($b))->texto('idToken', true)->ok();
        $id = Microsoft::validar($b->idToken);

        $usuario = null;
        if (!empty($id['oid'])) $usuario = Db::una('SELECT * FROM usuarios WHERE azure_oid = ?', [$id['oid']]);
        if (!$usuario) $usuario = Db::una('SELECT * FROM usuarios WHERE LOWER(correo) = ?', [$id['correo']]);
        if (!$usuario) $usuario = self::aprovisionar($id);

        if (empty($usuario['azure_oid']) && !empty($id['oid'])) {
            Db::ejecutar('UPDATE usuarios SET azure_oid = ? WHERE id = ?', [$id['oid'], $usuario['id']]);
            $usuario['azure_oid'] = $id['oid'];
        }
        self::asegurarAdminInicial($usuario);
        Http::json(self::abrirSesion($usuario));
    }

    public static function yo($p, $u)
    {
        $roles = $u['roles'];
        sort($roles);
        Http::json(['id' => $u['id'], 'correo' => $u['correo'], 'nombre' => $u['nombre'], 'roles' => $roles, 'conClave' => self::tieneClavePersonal($u['id'])]);
    }

    private static function tieneClavePersonal($id)
    {
        try {
            return Db::valor('SELECT password_hash IS NOT NULL FROM usuarios WHERE id = ?', [$id]) == 1;
        } catch (PDOException $e) {
            return false; // aún no se aplicó la migración V9
        }
    }

    /** Cambiar MI contraseña: solo si ya tengo una personal (la primera la pone un administrador o coordinador) y conozco la actual. */
    public static function miClave($p, $u)
    {
        $b = Http::cuerpo();
        (new Validar($b))->texto('actual', true, 200)->texto('nueva', true, 200)->ok();
        try {
            $hash = Db::valor('SELECT password_hash FROM usuarios WHERE id = ?', [$u['id']]);
        } catch (PDOException $e) {
            throw new NegocioException(503, 'MIGRACION_PENDIENTE', 'Falta ejecutar la migración V9 en la base de datos.');
        }
        if (!$hash) throw NegocioException::conflicto('SIN_CLAVE_PERSONAL', 'Tu cuenta aún no tiene contraseña personal: pídele a un administrador que te asigne una.');
        $clave = 'mi-clave:' . $u['id'];
        self::limitarIntentos($clave, false);
        if (!password_verify((string) $b->actual, $hash)) {
            self::limitarIntentos($clave, true);
            usleep(400000);
            // 422 y no 401: un 401 cerraría tu sesión en la pantalla
            throw NegocioException::invalido('CLAVE_ACTUAL_INCORRECTA', 'La contraseña actual no es correcta');
        }
        Usuarios::guardarClave((int) $u['id'], (string) $b->nueva);
        Http::sinContenido();
    }

    private static function admins()
    {
        return array_map('mb_strtolower', Config::lista('ADMIN_EMAILS'));
    }

    private static function aprovisionar(array $id)
    {
        // Con el acceso cerrado (AUTO_PROVISION=false) solo entran los pre-registrados; los correos de ADMIN_EMAILS siempre pueden (si no, una base nueva no tendría administrador).
        if (!Config::bool('AUTO_PROVISION', true) && !in_array($id['correo'], self::admins(), true)) {
            throw new NegocioException(403, 'USUARIO_NO_REGISTRADO',
                'Tu cuenta no está registrada en la plataforma. Pide a un administrador que te dé acceso.');
        }
        $codigoRol = in_array($id['correo'], self::admins(), true) ? 'ADMIN' : (string) Config::get('ROL_POR_DEFECTO', 'ANALISTA');
        $rolId = Db::valor('SELECT id FROM roles WHERE codigo = ?', [$codigoRol]);
        if (!$rolId) throw new RuntimeException('Rol inexistente: ' . $codigoRol);
        $uid = Db::transaccion(function () use ($id, $rolId) {
            $uid = Db::insertar('INSERT INTO usuarios (correo, nombre, azure_oid) VALUES (?, ?, ?)', [$id['correo'], $id['nombre'], $id['oid']]);
            Db::ejecutar('INSERT INTO usuario_roles (usuario_id, rol_id) VALUES (?, ?)', [$uid, $rolId]);
            return $uid;
        });
        return Usuarios::porId($uid);
    }

    /** Quien figura en ADMIN_EMAILS es administrador aunque ya existiera con otro rol. */
    private static function asegurarAdminInicial(array $usuario)
    {
        if (!in_array(mb_strtolower($usuario['correo']), self::admins(), true)) return;
        $rolId = Db::valor('SELECT id FROM roles WHERE codigo = ?', ['ADMIN']);
        if ($rolId) Db::ejecutar('INSERT IGNORE INTO usuario_roles (usuario_id, rol_id) VALUES (?, ?)', [$usuario['id'], $rolId]);
    }

    private static function abrirSesion(array $usuario)
    {
        if (!Util::bool($usuario['activo'])) throw new NegocioException(403, 'USUARIO_INACTIVO', 'Tu usuario está desactivado');
        Db::ejecutar('UPDATE usuarios SET ultimo_acceso = NOW(6) WHERE id = ?', [$usuario['id']]);
        $dto = Usuarios::dtos([$usuario])[0];
        $token = Jwt::emitir(['id' => $dto['id'], 'correo' => $dto['correo'], 'nombre' => $dto['nombre'], 'roles' => $dto['roles']]);
        return ['token' => $token, 'usuario' => $dto];
    }
}
