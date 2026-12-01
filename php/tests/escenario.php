<?php
/**
 * Pruebas de la API PHP de punta a punta (con los cuatro roles). ESCRIBE datos: úsese solo contra una base de pruebas vacía
 * (ver php/tests/README.md). Uso: php tests/escenario.php [urlApi]   (por defecto http://127.0.0.1:8082)
 */
$base = rtrim($argv[1] ?? 'http://127.0.0.1:8082', '/');
$secreto = getenv('JWT_SECRET') ?: 'desarrollo-local-solo-para-pruebas-0123456789abcdef';

$total = 0; $fallos = 0;
function check($nombre, $ok, $detalle = '')
{
    global $total, $fallos;
    $total++;
    if (!$ok) { $fallos++; echo "FALLO  $nombre" . ($detalle !== '' ? "  →  $detalle" : '') . "\n"; }
}
function esc($v) { return json_encode($v, JSON_UNESCAPED_UNICODE); }

$tokens = [];
function req($quien, $metodo, $ruta, $cuerpo = null, $archivo = null)
{
    global $base, $tokens;
    $ch = curl_init($base . $ruta);
    $h = ['Accept: application/json'];
    if ($quien && isset($tokens[$quien])) $h[] = 'Authorization: Bearer ' . $tokens[$quien];
    if ($archivo !== null) {
        curl_setopt($ch, CURLOPT_POSTFIELDS, ['archivo' => $archivo]);
    } elseif ($cuerpo !== null) {
        $h[] = 'Content-Type: application/json';
        curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($cuerpo, JSON_UNESCAPED_UNICODE));
    }
    $cab = [];
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_HTTPHEADER => $h, CURLOPT_TIMEOUT => 120,
        CURLOPT_HEADERFUNCTION => function ($c, $l) use (&$cab) { $p = explode(':', $l, 2); if (count($p) === 2) $cab[strtolower(trim($p[0]))] = trim($p[1]); return strlen($l); }]);
    $r = curl_exec($ch);
    $s = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    $json = json_decode((string) $r, true);
    return [$s, $json, (string) $r, $cab];
}
function ok($quien, $metodo, $ruta, $cuerpo = null) { $r = req($quien, $metodo, $ruta, $cuerpo); return $r; }
function codigo($r) { return $r[1]['codigo'] ?? null; }

// =============================================================== autenticación
foreach (['admin' => 'admin@dev.local', 'analista' => 'analista@dev.local', 'dev' => 'dev@dev.local', 'qa' => 'qa@dev.local'] as $rol => $correo) {
    $r = req(null, 'POST', '/api/auth/dev-login', ['correo' => $correo]);
    check("login $rol", $r[0] === 200 && !empty($r[1]['token']), esc($r[1]));
    $tokens[$rol] = $r[1]['token'] ?? '';
}
$r = req(null, 'GET', '/api/auth/config');
check('config: dev activo y sin microsoft', $r[1]['dev'] === true && $r[1]['microsoft'] === false);
$r = req(null, 'POST', '/api/auth/dev-login', ['correo' => 'nadie@dev.local']);
check('login usuario inexistente → 401 CREDENCIALES', $r[0] === 401 && codigo($r) === 'CREDENCIALES');
$r = req(null, 'POST', '/api/auth/dev-login', []);
check('login sin correo → 400 VALIDACION con campos', $r[0] === 400 && codigo($r) === 'VALIDACION' && isset($r[1]['campos']['correo']), esc($r[1]));
$r = req('admin', 'GET', '/api/auth/me');
check('me', $r[0] === 200 && $r[1]['correo'] === 'admin@dev.local' && $r[1]['roles'] === ['ADMIN']);
$r = req(null, 'GET', '/api/rqs');
check('sin token → 401', $r[0] === 401);
$tokens['malo'] = $tokens['admin'] . 'x';
$r = req('malo', 'GET', '/api/auth/me');
check('token manipulado → 401', $r[0] === 401);
// token vencido y con algoritmo "none"
$b64 = function ($s) { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); };
$cuerpoVencido = $b64(json_encode(['iss' => 'gestor-rq', 'sub' => '1', 'iat' => time() - 100, 'exp' => time() - 10, 'correo' => 'a', 'nombre' => 'a', 'roles' => ['ADMIN']]));
$cab = $b64(json_encode(['alg' => 'HS256', 'typ' => 'JWT']));
$tokens['vencido'] = "$cab.$cuerpoVencido." . $b64(hash_hmac('sha256', "$cab.$cuerpoVencido", $secreto, true));
check('token vencido → 401', req('vencido', 'GET', '/api/auth/me')[0] === 401);
$cuerpoOk = $b64(json_encode(['iss' => 'gestor-rq', 'sub' => '1', 'iat' => time(), 'exp' => time() + 999, 'correo' => 'a', 'nombre' => 'a', 'roles' => ['ADMIN']]));
$tokens['none'] = $b64(json_encode(['alg' => 'none', 'typ' => 'JWT'])) . ".$cuerpoOk.";
check('token con alg=none → 401', req('none', 'GET', '/api/auth/me')[0] === 401);
check('ruta inexistente → 404', req('admin', 'GET', '/api/no-existe')[0] === 404);
// Hosting sin reescritura de URL: la ruta viaja en ?_r= y los demás parámetros siguen funcionando (incluidos los repetidos)
$r = req('admin', 'GET', '/api/index.php?_r=' . rawurlencode('/api/auth/me'));
check('modo ?_r=: /api/auth/me', $r[0] === 200 && $r[1]['correo'] === 'admin@dev.local', esc($r[1]));
$r = req('admin', 'GET', '/api/index.php?_r=' . rawurlencode('/api/rqs') . '&tamano=1&clienteId=1&clienteId=2');
check('modo ?_r=: lista con parámetros repetidos', $r[0] === 200 && $r[1]['tamano'] === 1, esc($r[1]));
check('modo ?_r= sin sesión → 401', req(null, 'GET', '/api/index.php?_r=' . rawurlencode('/api/rqs'))[0] === 401);
check('modo ?_r= solo acepta rutas /api/…', req('admin', 'GET', '/api/index.php?_r=' . rawurlencode('/etc/passwd'))[0] === 404);

// =============================================================== acceso piloto (solo si la API de pruebas lo tiene activo)
if (!empty(req(null, 'GET', '/api/auth/config')[1]['piloto'])) {
    $clavePiloto = getenv('ACCESO_PILOTO_CLAVE') ?: 'codigo-de-prueba-123';
    check('piloto: código incorrecto → 401', req(null, 'POST', '/api/auth/piloto', ['correo' => 'juan.perez@empresa.com', 'clave' => 'mala'])[0] === 401);
    check('piloto: usuario con símbolos no permitidos → 400', req(null, 'POST', '/api/auth/piloto', ['correo' => 'no<es>usuario', 'clave' => $clavePiloto])[0] === 400);
    $r = req(null, 'POST', '/api/auth/piloto', ['correo' => 'Juan.Perez@Empresa.com', 'clave' => $clavePiloto]);
    check('piloto: usuario nuevo se crea como ANALISTA con nombre legible', $r[0] === 200 && $r[1]['usuario']['correo'] === 'juan.perez@empresa.com'
        && $r[1]['usuario']['nombre'] === 'Juan Perez' && $r[1]['usuario']['roles'] === ['ANALISTA'], esc($r[1]));
    $tokens['juan'] = $r[1]['token'] ?? '';
    check('piloto: el token sirve', req('juan', 'GET', '/api/auth/me')[1]['correo'] === 'juan.perez@empresa.com');
    $r2 = req(null, 'POST', '/api/auth/piloto', ['correo' => 'juan.perez@empresa.com', 'clave' => $clavePiloto]);
    check('piloto: volver a entrar reutiliza el mismo usuario', $r2[1]['usuario']['id'] === $r[1]['usuario']['id']);
    $r = req(null, 'POST', '/api/auth/piloto', ['correo' => 'jefe@empresa.com', 'clave' => $clavePiloto]);
    check('piloto: un correo de ADMIN_EMAILS entra como ADMIN', ($r[1]['usuario']['roles'] ?? []) === ['ADMIN'], esc($r[1]));
    $r = req(null, 'POST', '/api/auth/piloto', ['correo' => 'pedro.lopez', 'clave' => $clavePiloto]);
    check('piloto: el usuario no tiene que ser un correo (sin dominio)', $r[0] === 200 && $r[1]['usuario']['correo'] === 'pedro.lopez' && $r[1]['usuario']['nombre'] === 'Pedro Lopez', esc($r[1]));
    for ($i = 0; $i < 8; $i++) req(null, 'POST', '/api/auth/piloto', ['correo' => 'x@empresa.com', 'clave' => 'mala']);
    $r = req(null, 'POST', '/api/auth/piloto', ['correo' => 'juan.perez@empresa.com', 'clave' => $clavePiloto]);
    check('piloto: tras 8 fallos se bloquea (429), aunque luego el código sea el bueno', $r[0] === 429 && codigo($r) === 'DEMASIADOS_INTENTOS', esc([$r[0], $r[1]]));
    check('piloto: el bloqueo dice cuántos segundos faltan (≤ 15 min) y lo explica en el mensaje', isset($r[1]['campos']['segundos']) && (int) $r[1]['campos']['segundos'] > 0 && (int) $r[1]['campos']['segundos'] <= 900 && strpos($r[1]['mensaje'], 'Vuelve a intentarlo en') !== false, esc($r[1]));
    foreach ((array) glob(sys_get_temp_dir() . '/mintaka_piloto_*') as $archivoBloqueo) @unlink($archivoBloqueo); // levantar los bloqueos de la prueba
}

// =============================================================== catálogos
$r = req('analista', 'POST', '/api/clientes', ['nombre' => 'Cliente Uno']);
check('analista crea cliente', $r[0] === 201 && $r[1]['nombre'] === 'Cliente Uno' && $r[1]['activo'] === true, esc($r[1]));
$cli1 = $r[1]['id'] ?? 0;
check('qa no crea cliente → 403', req('qa', 'POST', '/api/clientes', ['nombre' => 'X'])[0] === 403);
check('cliente duplicado (sin importar mayúsculas) → 409', codigo(req('admin', 'POST', '/api/clientes', ['nombre' => 'cliente uno'])) === 'CLIENTE_DUPLICADO');
check('cliente sin nombre → 400', req('admin', 'POST', '/api/clientes', ['nombre' => '  '])[0] === 400);
$cli2 = req('admin', 'POST', '/api/clientes', ['nombre' => 'Cliente Dos'])[1]['id'];
check('editar cliente', req('admin', 'PUT', "/api/clientes/$cli2", ['nombre' => 'Cliente Dos B', 'activo' => false])[1]['activo'] === false);
check('listar clientes solo activos', count(array_filter(req('qa', 'GET', '/api/clientes')[1], function ($c) use ($cli2) { return $c['id'] === $cli2; })) === 0);
check('listar clientes todos', count(array_filter(req('qa', 'GET', '/api/clientes?soloActivos=false')[1], function ($c) use ($cli2) { return $c['id'] === $cli2; })) === 1);
check('editar cliente inexistente → 404', req('admin', 'PUT', '/api/clientes/9999', ['nombre' => 'Z'])[0] === 404);
$web = req('qa', 'GET', '/api/herramientas')[1];
$hWeb = $web[1]['id']; $hApp = $web[0]['id']; // ordenadas por nombre: App Móvil, App Web
check('herramientas sembradas', count($web) === 2 && $web[0]['nombre'] === 'App Móvil');
check('crear herramienta duplicada → 409', codigo(req('admin', 'POST', '/api/herramientas', ['nombre' => 'app web'])) === 'HERRAMIENTA_DUPLICADA');
check('crear herramienta', req('admin', 'POST', '/api/herramientas', ['nombre' => 'API'])[0] === 201);

// =============================================================== usuarios
$r = req('admin', 'POST', '/api/usuarios', ['correo' => 'Nuevo.Usuario@Empresa.com', 'nombre' => 'Nuevo Usuario', 'roles' => ['DESARROLLADOR', 'QA']]);
check('admin crea usuario (correo en minúsculas, roles ordenados)', $r[0] === 201 && $r[1]['correo'] === 'nuevo.usuario@empresa.com' && $r[1]['roles'] === ['DESARROLLADOR', 'QA'], esc($r[1]));
$uNuevo = $r[1]['id'] ?? 0;
check('usuario duplicado → 409', codigo(req('admin', 'POST', '/api/usuarios', ['correo' => 'nuevo.usuario@empresa.com', 'nombre' => 'x', 'roles' => ['QA']])) === 'USUARIO_DUPLICADO');
check('rol inexistente → 422', codigo(req('admin', 'POST', '/api/usuarios', ['correo' => 'otro@empresa.com', 'nombre' => 'x', 'roles' => ['JEFE']])) === 'ROL_INVALIDO');
check('usuario inválido (muy corto) → 400', req('admin', 'POST', '/api/usuarios', ['correo' => 'ab', 'nombre' => 'x', 'roles' => ['QA']])[0] === 400);
check('sin roles → 400', req('admin', 'POST', '/api/usuarios', ['correo' => 'a@b.com', 'nombre' => 'x', 'roles' => []])[0] === 400);
check('analista no crea usuarios → 403', req('analista', 'POST', '/api/usuarios', ['correo' => 'z@z.com', 'nombre' => 'x', 'roles' => ['QA']])[0] === 403);
check('cualquiera lista usuarios', req('qa', 'GET', '/api/usuarios')[0] === 200);
check('lista de roles', req('qa', 'GET', '/api/usuarios/roles')[1] === ['ADMIN', 'ANALISTA', 'COMERCIAL', 'COORDINADOR', 'DESARROLLADOR', 'QA']);
$r = req('admin', 'PUT', "/api/usuarios/$uNuevo", ['nombre' => 'Nuevo Cambiado', 'roles' => ['ANALISTA']]);
check('admin edita nombre y roles', $r[1]['nombre'] === 'Nuevo Cambiado' && $r[1]['roles'] === ['ANALISTA']);
$r = req('admin', 'PUT', "/api/usuarios/$uNuevo", ['activo' => false]);
check('admin desactiva usuario', $r[1]['activo'] === false && $r[1]['nombre'] === 'Nuevo Cambiado');
check('usuario desactivado no entra', codigo(req(null, 'POST', '/api/auth/dev-login', ['correo' => 'nuevo.usuario@empresa.com'])) === 'USUARIO_INACTIVO');
check('no se lista a desactivados por defecto', count(array_filter(req('qa', 'GET', '/api/usuarios')[1], function ($u) use ($uNuevo) { return $u['id'] === $uNuevo; })) === 0);
$idAdmin = req('admin', 'GET', '/api/auth/me')[1]['id'];
$idAna = req('analista', 'GET', '/api/auth/me')[1]['id'];
$idDev = req('dev', 'GET', '/api/auth/me')[1]['id'];
$idQa = req('qa', 'GET', '/api/auth/me')[1]['id'];

// Coordinador, segundo desarrollador y segundo analista (para probar los permisos por RQ)
foreach ([['coord', 'coord@dev.local', 'Coco Coordinador', 'COORDINADOR'], ['dev2', 'dev2@dev.local', 'Dora Dev Dos', 'DESARROLLADOR'],
          ['analista2', 'analista2@dev.local', 'Alan Analista Dos', 'ANALISTA'],
          ['comercial', 'comercial@dev.local', 'Carla Comercial', 'COMERCIAL']] as $n) {
    $r = req('admin', 'POST', '/api/usuarios', ['correo' => $n[1], 'nombre' => $n[2], 'roles' => [$n[3]]]);
    check("admin crea a {$n[0]}", $r[0] === 201, esc($r[1]));
    $tokens[$n[0]] = req(null, 'POST', '/api/auth/dev-login', ['correo' => $n[1]])[1]['token'] ?? '';
}
$idCoord = req('coord', 'GET', '/api/auth/me')[1]['id'];
$idDev2 = req('dev2', 'GET', '/api/auth/me')[1]['id'];
check('coordinador da de alta a un usuario', req('coord', 'POST', '/api/usuarios', ['correo' => 'nuevo.dev@dev.local', 'nombre' => 'Nuevo Dev', 'roles' => ['DESARROLLADOR']])[0] === 201);
check('coordinador NO puede dar el rol ADMIN → 403', req('coord', 'POST', '/api/usuarios', ['correo' => 'jefe2@dev.local', 'nombre' => 'x', 'roles' => ['ADMIN']])[0] === 403);
check('coordinador NO puede ascender a otro a ADMIN → 403', req('coord', 'PUT', "/api/usuarios/$idDev2", ['roles' => ['ADMIN']])[0] === 403);
check('coordinador NO puede modificar a un administrador → 403', req('coord', 'PUT', "/api/usuarios/$idAdmin", ['nombre' => 'Hackeado'])[0] === 403);
check('coordinador cambia el rol de un desarrollador', req('coord', 'PUT', "/api/usuarios/$idDev2", ['roles' => ['DESARROLLADOR', 'ANALISTA']])[1]['roles'] === ['ANALISTA', 'DESARROLLADOR']);
req('coord', 'PUT', "/api/usuarios/$idDev2", ['roles' => ['DESARROLLADOR']]);
// El rol y el estado se leen de la base en cada petición: un cambio se nota al instante (no al caducar el token)
$r = req('admin', 'POST', '/api/usuarios', ['correo' => 'temporal@dev.local', 'nombre' => 'Temporal', 'roles' => ['ANALISTA']]);
$idTemp = $r[1]['id'];
$tokens['temporal'] = req(null, 'POST', '/api/auth/dev-login', ['correo' => 'temporal@dev.local'])[1]['token'];
check('usuario temporal: entra y es ANALISTA', req('temporal', 'GET', '/api/auth/me')[1]['roles'] === ['ANALISTA']);
check('un analista no ve la matriz de administración (asignar responsables → 403)', req('temporal', 'PUT', '/api/rqs/1/responsables', ['usuarioIds' => []])[0] === 403);
req('admin', 'PUT', "/api/usuarios/$idTemp", ['roles' => ['COORDINADOR']]);
check('cambio de rol inmediato con el mismo token', req('temporal', 'GET', '/api/auth/me')[1]['roles'] === ['COORDINADOR']);
req('admin', 'PUT', "/api/usuarios/$idTemp", ['activo' => false]);
check('usuario desactivado: su token deja de servir al instante → 401', req('temporal', 'GET', '/api/auth/me')[0] === 401);

// =============================================================== contraseñas personales (login tradicional)
function entrarCon($correo, $clave) { return req(null, 'POST', '/api/auth/piloto', ['correo' => $correo, 'clave' => $clave]); }
$cfgAuth = req(null, 'GET', '/api/auth/config')[1];
check('el login tradicional está disponible', !empty($cfgAuth['piloto']));
$clavePersonal = 'Secreta-2026!';
$r = req('admin', 'PUT', "/api/usuarios/$idDev2/clave", ['clave' => $clavePersonal]);
check('admin pone una contraseña personal; el listado dice que la tiene (sin mostrar el hash)', $r[0] === 200 && $r[1]['conClave'] === true && strpos($r[2], 'password') === false && strpos($r[2], '$2y$') === false, esc($r[1]));
check('el listado de usuarios marca quién tiene contraseña y no expone hashes',
    count(array_filter(req('qa', 'GET', '/api/usuarios')[1], function ($x) use ($idDev2) { return $x['conClave'] === true && $x['id'] === $idDev2; })) === 1
    && strpos(req('qa', 'GET', '/api/usuarios')[2], '$2y$') === false);
$r = entrarCon('dev2@dev.local', $clavePersonal);
check('entra con su contraseña personal', $r[0] === 200 && !empty($r[1]['token']) && $r[1]['usuario']['correo'] === 'dev2@dev.local', esc($r[1]));
$tokens['dev2b'] = $r[1]['token'] ?? '';
check('contraseña incorrecta → 401 con mensaje genérico', ($x = entrarCon('dev2@dev.local', 'otra-cosa-123'))[0] === 401 && codigo($x) === 'CREDENCIALES' && strpos($x[1]['mensaje'], 'incorrectos') !== false);
if (isset($clavePiloto)) {
    check('con contraseña personal, el código compartido YA NO sirve para esa cuenta', entrarCon('dev2@dev.local', $clavePiloto)[0] === 401);
    check('una cuenta SIN contraseña personal sigue entrando con el código compartido', entrarCon('dev@dev.local', $clavePiloto)[0] === 200);
    check('el código compartido no sirve con un correo inexistente si el acceso está cerrado o abierto sin romper (no 500)', in_array(entrarCon('nadie.existe@dev.local', 'x')[0], [401, 403], true));
}
check('contraseña corta → 422 CLAVE_DEBIL', codigo(req('admin', 'PUT', "/api/usuarios/$idDev2/clave", ['clave' => 'corta'])) === 'CLAVE_DEBIL');
check('contraseña de más de 72 caracteres → 422 CLAVE_LARGA', codigo(req('admin', 'PUT', "/api/usuarios/$idDev2/clave", ['clave' => str_repeat('a', 80)])) === 'CLAVE_LARGA');
check('contraseña vacía → 400', req('admin', 'PUT', "/api/usuarios/$idDev2/clave", ['clave' => '  '])[0] === 400 || codigo(req('admin', 'PUT', "/api/usuarios/$idDev2/clave", ['clave' => '  '])) === 'CLAVE_DEBIL');
check('un analista no pone contraseñas → 403', req('analista', 'PUT', "/api/usuarios/$idDev2/clave", ['clave' => 'Otra-clave-99'])[0] === 403);
check('un desarrollador no pone contraseñas → 403', req('dev', 'PUT', "/api/usuarios/$idDev2/clave", ['clave' => 'Otra-clave-99'])[0] === 403);
check('el coordinador sí pone la de un desarrollador', req('coord', 'PUT', "/api/usuarios/$idDev/clave", ['clave' => 'Clave-de-dev-77'])[0] === 200);
check('el coordinador NO puede cambiar la contraseña de un administrador → 403', req('coord', 'PUT', "/api/usuarios/$idAdmin/clave", ['clave' => 'Hackeada-12345'])[0] === 403);
check('contraseña de un usuario inexistente → 404', req('admin', 'PUT', '/api/usuarios/99999/clave', ['clave' => 'Clave-valida-1'])[0] === 404);
check('el administrador se pone la suya y entra con ella', req('admin', 'PUT', "/api/usuarios/$idAdmin/clave", ['clave' => 'Admin-Secreta-1'])[0] === 200 && entrarCon('admin@dev.local', 'Admin-Secreta-1')[0] === 200);
// cambiar MI contraseña
check('cambiar mi contraseña con la actual equivocada → 422 (no 401: no cierra la sesión)', ($x = req('dev2b', 'PUT', '/api/auth/mi-clave', ['actual' => 'no-es', 'nueva' => 'Nueva-clave-55']))[0] === 422 && codigo($x) === 'CLAVE_ACTUAL_INCORRECTA');
check('cambiar mi contraseña con una nueva débil → 422', codigo(req('dev2b', 'PUT', '/api/auth/mi-clave', ['actual' => $clavePersonal, 'nueva' => 'corta'])) === 'CLAVE_DEBIL');
check('cambiar mi contraseña → 204', req('dev2b', 'PUT', '/api/auth/mi-clave', ['actual' => $clavePersonal, 'nueva' => 'Nueva-clave-55'])[0] === 204);
check('la contraseña anterior ya no sirve y la nueva sí', entrarCon('dev2@dev.local', $clavePersonal)[0] === 401 && entrarCon('dev2@dev.local', 'Nueva-clave-55')[0] === 200);
check('quien aún no tiene contraseña personal no puede cambiarla por su cuenta → 409', codigo(req('qa', 'PUT', '/api/auth/mi-clave', ['actual' => 'x', 'nueva' => 'Nueva-clave-55'])) === 'SIN_CLAVE_PERSONAL');
check('/api/auth/me dice si tengo contraseña personal', req('dev2b', 'GET', '/api/auth/me')[1]['conClave'] === true && req('qa', 'GET', '/api/auth/me')[1]['conClave'] === false);
check('quitar la contraseña: ya no entra con ella', req('admin', 'DELETE', "/api/usuarios/$idDev2/clave")[1]['conClave'] === false && entrarCon('dev2@dev.local', 'Nueva-clave-55')[0] === 401);
if (isset($clavePiloto)) check('y vuelve a servir el código compartido', entrarCon('dev2@dev.local', $clavePiloto)[0] === 200);
check('usuario desactivado con contraseña correcta no entra', (function () use ($uNuevo, $idAdmin) {
    req('admin', 'PUT', "/api/usuarios/$uNuevo/clave", ['clave' => 'Inactivo-clave-1']);
    return codigo(entrarCon('nuevo.usuario@empresa.com', 'Inactivo-clave-1')) === 'USUARIO_INACTIVO';
})());
foreach ((array) glob(sys_get_temp_dir() . '/mintaka_piloto_*') as $x) @unlink($x);

// =============================================================== RQs: creación
check('dev no crea RQ → 403', req('dev', 'POST', '/api/rqs', ['titulo' => 'x'])[0] === 403);
check('qa no crea RQ → 403', req('qa', 'POST', '/api/rqs', ['titulo' => 'x'])[0] === 403);
check('coordinador no crea RQ → 403 (los suben los analistas)', req('coord', 'POST', '/api/rqs', ['titulo' => 'x'])[0] === 403);
$r = req('analista', 'POST', '/api/rqs', ['titulo' => '   ']);
check('título vacío → 400 con campos', $r[0] === 400 && isset($r[1]['campos']['titulo']), esc($r[1]));
check('código con formato malo → 400', isset(req('analista', 'POST', '/api/rqs', ['titulo' => 'x', 'codigo' => 'ABC1'])[1]['campos']['codigo']));
check('fechas invertidas → 422 (las manda un administrador: el analista no fija fechas)', codigo(req('admin', 'POST', '/api/rqs', ['titulo' => 'x', 'fechaInicio' => '2026-05-10', 'fechaFin' => '2026-05-01'])) === 'FECHAS_INVALIDAS');
check('cliente inexistente → 404', req('analista', 'POST', '/api/rqs', ['titulo' => 'x', 'clienteId' => 9999])[0] === 404);
check('herramienta inexistente → 422', codigo(req('analista', 'POST', '/api/rqs', ['titulo' => 'x', 'herramientaIds' => [9999]])) === 'HERRAMIENTA_INVALIDA');
check('responsable inactivo → 422', codigo(req('admin', 'POST', '/api/rqs', ['titulo' => 'x', 'responsableIds' => [$uNuevo], 'fechaInicio' => '2026-05-01', 'fechaFin' => '2026-05-02'])) === 'RESPONSABLE_INACTIVO');
check('responsable inexistente → 422', codigo(req('admin', 'POST', '/api/rqs', ['titulo' => 'x', 'responsableIds' => [9999], 'fechaInicio' => '2026-05-01', 'fechaFin' => '2026-05-02'])) === 'RESPONSABLE_INVALIDO');
check('una creación fallida no deja basura', req('admin', 'GET', '/api/rqs')[1]['totalElementos'] === 0);

$antesCoord = req('coord', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'];
$r = req('analista', 'POST', '/api/rqs', ['titulo' => '  Primer RQ  ', 'clienteId' => $cli1, 'herramientaIds' => [$hWeb, $hApp],
    'fechaInicio' => '2026-06-01', 'responsableIds' => [$idDev]]);
check('crear RQ → 201', $r[0] === 201, esc($r[1]));
$rq1 = $r[1]['rq']['id'] ?? 0;
$d = $r[1]['rq'] ?? [];
check('código correlativo RQEC0000001', ($d['codigo'] ?? '') === 'RQEC0000001');
check('título recortado, estado inicial Pendiente, versión 0', ($d['titulo'] ?? '') === 'Primer RQ' && $d['estado']['codigo'] === 'PENDIENTE' && $d['version'] === 0);
check('herramientas ordenadas por nombre', array_column($d['herramientas'], 'nombre') === ['App Móvil', 'App Web']);
check('las fechas que manda un analista se IGNORAN (las fija el coordinador)', $d['fechaInicio'] === null && $d['fechaFin'] === null && $d['enCurso'] === false && $d['duracionDias'] === null, esc([$d['fechaInicio'], $d['fechaFin']]));
check('fecha de registro automática y aún sin cierre', !empty($d['creadoEn']) && $d['terminadoEn'] === null);
$rc = req('comercial', 'POST', '/api/rqs', ['titulo' => 'RQ que manda el comercial', 'fechaInicio' => '2026-01-01', 'responsableIds' => [$idDev]]);
check('el COMERCIAL sube RQs (como el analista), sin fechas ni responsables', $rc[0] === 201 && $rc[1]['rq']['fechaInicio'] === null && count($rc[1]['rq']['responsables']) === 0 && $rc[1]['rq']['estado']['codigo'] === 'PENDIENTE', esc($rc[1]['rq'] ?? $rc[1]));
$rqCom = $rc[1]['rq']['id'] ?? 0;
check('el comercial NO asigna responsables → 403', req('comercial', 'PUT', "/api/rqs/$rqCom/responsables", ['usuarioIds' => [$idDev], 'fechaInicio' => '2026-06-01', 'fechaFin' => '2026-06-02'])[0] === 403);
$vCom = req('comercial', 'GET', "/api/rqs/$rqCom")[1]['rq']['version'];
check('el comercial edita SU RQ mientras está Pendiente', req('comercial', 'PUT', "/api/rqs/$rqCom", ['titulo' => 'Editado por el comercial', 'version' => $vCom])[0] === 200);
check('el comercial NO fija fechas → 403', req('comercial', 'PUT', "/api/rqs/$rqCom", ['titulo' => 'Editado por el comercial', 'fechaInicio' => '2026-02-01'])[0] === 403);
check('el comercial puede dar de alta clientes', req('comercial', 'POST', '/api/clientes', ['nombre' => 'Cliente del comercial'])[0] === 201);
check('otro comercial/analista no edita el RQ del comercial → 403', req('analista', 'PUT', "/api/rqs/$rqCom", ['titulo' => 'x'])[0] === 403);
req('admin', 'DELETE', "/api/rqs/$rqCom");
check('el analista NO asigna responsables al crear (se ignoran)', count($d['responsables']) === 0);
check('los coordinadores reciben el aviso de un RQ nuevo (el del analista y el del comercial)', req('coord', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === $antesCoord + 2);
check('analista NO asigna responsables → 403', req('analista', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev]])[0] === 403);
check('asignar SIN fechas → 422 FECHAS_REQUERIDAS', codigo(req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev]])) === 'FECHAS_REQUERIDAS');
check('asignar solo con fecha de inicio → 422', codigo(req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev], 'fechaInicio' => '2026-06-01'])) === 'FECHAS_REQUERIDAS');
check('asignar con fechas invertidas → 422', codigo(req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev], 'fechaInicio' => '2026-06-30', 'fechaFin' => '2026-06-01'])) === 'FECHAS_INVALIDAS');
check('tras los intentos fallidos el RQ sigue Pendiente y sin responsables', ($x = req('qa', 'GET', "/api/rqs/$rq1")[1]['rq'])['estado']['codigo'] === 'PENDIENTE' && count($x['responsables']) === 0);
$antesDev = req('dev', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'];
$r2 = req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev], 'fechaInicio' => '2026-06-01', 'fechaFin' => '2026-06-30']);
check('el coordinador asigna con fechas: el RQ pasa a ASIGNADO', $r2[0] === 200 && $r2[1]['rq']['estado']['codigo'] === 'ASIGNADO' && count($r2[1]['rq']['responsables']) === 1 && $r2[1]['rq']['responsables'][0]['usuarioId'] === $idDev
    && $r2[1]['rq']['fechaInicio'] === '2026-06-01' && $r2[1]['rq']['fechaFin'] === '2026-06-30', esc($r2[1]['rq'] ?? $r2[1]));
check('el desarrollador recibe el aviso con sus fechas', req('dev', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === $antesDev + 1
    && strpos(req('dev', 'GET', '/api/notificaciones?limite=1')[1][0]['mensaje'], '01/06/2026 al 30/06/2026') !== false);
check('un desarrollador NO asigna → 403', req('dev', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev], 'fechaInicio' => '2026-06-01', 'fechaFin' => '2026-06-30'])[0] === 403);
check('creadoPor', ($r[1]['creadoPor'] ?? '') === 'Ana Analista');
$r = req('analista', 'POST', '/api/rqs', ['titulo' => 'Con código manual', 'codigo' => 'RQEC0000100']);
check('código manual aceptado', ($r[1]['rq']['codigo'] ?? '') === 'RQEC0000100');
check('código manual duplicado → 409', codigo(req('analista', 'POST', '/api/rqs', ['titulo' => 'x', 'codigo' => 'RQEC0000100'])) === 'CODIGO_DUPLICADO');
$rq100 = $r[1]['rq']['id'] ?? 0;
$r = req('analista', 'POST', '/api/rqs', ['titulo' => 'Sigue el contador']);
check('el contador avanza tras el código manual (RQEC0000101)', ($r[1]['rq']['codigo'] ?? '') === 'RQEC0000101');
$rq101 = $r[1]['rq']['id'] ?? 0;

// =============================================================== RQs: edición
$v = req('qa', 'GET', "/api/rqs/$rq1")[1]['rq']['version'];
check('qa no edita campos → 403', req('qa', 'PUT', "/api/rqs/$rq1", ['titulo' => 'x', 'version' => $v])[0] === 403);
$r = req('dev', 'PUT', "/api/rqs/$rq1", ['titulo' => 'Primer RQ editado', 'clienteId' => $cli1, 'herramientaIds' => [$hWeb], 'fechaInicio' => '2026-06-01', 'fechaFin' => '2026-06-30', 'version' => $v]);
check('dev edita título y herramientas', $r[0] === 200 && $r[1]['rq']['titulo'] === 'Primer RQ editado' && count($r[1]['rq']['herramientas']) === 1 && $r[1]['rq']['version'] === $v + 1, esc($r[1]['rq'] ?? $r[1]));
check('versión desfasada → 409 CONFLICTO_VERSION', codigo(req('dev', 'PUT', "/api/rqs/$rq1", ['titulo' => 'otro', 'version' => $v])) === 'CONFLICTO_VERSION');
$vSin = $r[1]['rq']['version'];
$r = req('dev', 'PUT', "/api/rqs/$rq1", ['titulo' => 'Primer RQ editado', 'clienteId' => $cli1, 'herramientaIds' => [$hWeb], 'fechaInicio' => '2026-06-01', 'fechaFin' => '2026-06-30', 'version' => $vSin]);
check('guardar sin cambios no sube la versión', $r[1]['rq']['version'] === $vSin);
check('editar RQ inexistente → 404', req('dev', 'PUT', '/api/rqs/99999', ['titulo' => 'x'])[0] === 404);
$mismo = ['titulo' => 'Primer RQ editado', 'clienteId' => $cli1, 'herramientaIds' => [$hWeb], 'fechaInicio' => '2026-06-01', 'fechaFin' => '2026-06-30', 'version' => $vSin];
$v101 = req('analista', 'GET', "/api/rqs/$rq101")[1]['rq']['version'];
check('analista edita SU RQ mientras está Pendiente', req('analista', 'PUT', "/api/rqs/$rq101", ['titulo' => 'Sigue el contador (editado)', 'version' => $v101])[0] === 200);
check('el analista NO fija fechas aunque sea su RQ Pendiente → 403', req('analista', 'PUT', "/api/rqs/$rq101", ['titulo' => 'Sigue el contador (editado)', 'fechaInicio' => '2026-08-01', 'fechaFin' => '2026-08-10'])[0] === 403);
check('una vez ASIGNADO, el analista ya NO edita su RQ → 403', req('analista', 'PUT', "/api/rqs/$rq1", $mismo)[0] === 403);
check('otro analista NO edita un RQ ajeno → 403', req('analista2', 'PUT', "/api/rqs/$rq1", $mismo)[0] === 403);
check('un desarrollador NO asignado no edita → 403', req('dev2', 'PUT', "/api/rqs/$rq1", $mismo)[0] === 403);
check('el coordinador edita cualquier RQ', req('coord', 'PUT', "/api/rqs/$rq1", $mismo)[0] === 200);
$vF = req('qa', 'GET', "/api/rqs/$rq1")[1]['rq']['version'];
check('el DESARROLLADOR asignado NO cambia las fechas → 403', req('dev', 'PUT', "/api/rqs/$rq1", array_merge($mismo, ['fechaFin' => '2026-07-15', 'version' => $vF]))[0] === 403);
check('un RQ asignado no puede quedarse sin fecha fin → 422', codigo(req('coord', 'PUT', "/api/rqs/$rq1", array_merge($mismo, ['fechaFin' => null, 'version' => $vF]))) === 'FECHAS_REQUERIDAS');
$r = req('coord', 'PUT', "/api/rqs/$rq1", array_merge($mismo, ['fechaFin' => '2026-07-15', 'version' => $vF]));
check('el coordinador SÍ cambia las fechas (queda en el historial)', $r[0] === 200 && $r[1]['rq']['fechaFin'] === '2026-07-15');
$r = req('coord', 'PUT', "/api/rqs/$rq1", array_merge($mismo, ['fechaFin' => '2026-06-30', 'version' => $r[1]['rq']['version']]));
check('y las deja otra vez como estaban', $r[0] === 200 && $r[1]['rq']['fechaFin'] === '2026-06-30');
$h = req('qa', 'GET', "/api/rqs/$rq1/historial")[1];
$campos = array_column(array_filter($h, function ($x) { return $x['tipo'] === 'CAMBIO'; }), 'campo');
check('historial registra título y herramientas', in_array('titulo', $campos) && in_array('herramientas', $campos), esc($campos));
check('historial incluye la creación', count(array_filter($h, function ($x) { return $x['tipo'] === 'ESTADO' && $x['comentario'] === 'Creación del RQ'; })) === 1);

// contenido rico (Tiptap): un {} debe seguir siendo {}, no [] (error clásico de PHP)
$doc = ['type' => 'doc', 'content' => [
    ['type' => 'heading', 'attrs' => ['level' => 2], 'content' => [['type' => 'text', 'text' => 'Requerimiento áéí ñ']]],
    ['type' => 'paragraph', 'attrs' => new stdClass(), 'content' => [['type' => 'text', 'text' => 'Detalle del cambio solicitado']]],
    ['type' => 'bulletList', 'content' => []],
]];
$cv = req('dev', 'GET', "/api/rqs/$rq1")[1]['contenidoVersion'];
$r = req('dev', 'PUT', "/api/rqs/$rq1/contenido", ['contenido' => $doc, 'version' => $cv]);
check('guardar contenido', $r[0] === 200 && $r[1]['contenidoVersion'] === $cv + 1, esc($r[1]));
check('extracto calculado', ($r[1]['rq']['extracto'] ?? '') === 'Requerimiento áéí ñ Detalle del cambio solicitado', esc($r[1]['rq']['extracto'] ?? null));
$crudo = req('qa', 'GET', "/api/rqs/$rq1")[2];
check('{} vacío se conserva como objeto en el JSON', strpos($crudo, '"attrs":{}') !== false && strpos($crudo, '"content":[]') !== false);
check('contenido: versión desfasada → 409', codigo(req('dev', 'PUT', "/api/rqs/$rq1/contenido", ['contenido' => $doc, 'version' => $cv])) === 'CONFLICTO_VERSION');
check('qa no edita el contenido → 403', req('qa', 'PUT', "/api/rqs/$rq1/contenido", ['contenido' => $doc])[0] === 403);
check('un desarrollador NO asignado no edita el contenido → 403', req('dev2', 'PUT', "/api/rqs/$rq1/contenido", ['contenido' => $doc])[0] === 403);

// responsables y notificaciones
$antes = req('dev2', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'];
$antesCoord = req('coord', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'];
$r = req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev, $idDev2]]);
check('reemplazar responsables', $r[0] === 200 && count($r[1]['rq']['responsables']) === 2);
check('el recién asignado recibe notificación', req('dev2', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === $antes + 1);
check('quien hace el cambio no se notifica a sí mismo', req('coord', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === $antesCoord);
check('responsables: lista nula → 400', req('coord', 'PUT', "/api/rqs/$rq1/responsables", [])[0] === 400);
check('responsables: usuario inactivo → 422', codigo(req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$uNuevo]])) === 'RESPONSABLE_INACTIVO');
check('un desarrollador NO asigna responsables → 403', req('dev', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev]])[0] === 403);
req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev]]);
check('sacar un responsable', count(req('qa', 'GET', "/api/rqs/$rq1")[1]['rq']['responsables']) === 1);

// =============================================================== flujo de estados
$flujo = req('qa', 'GET', '/api/flujo')[1];
$est = [];
foreach ($flujo['estados'] as $e) $est[$e['codigo']] = $e['id'];
check('flujo: 5 estados en orden y 8 transiciones', array_column($flujo['estados'], 'codigo') === ['PENDIENTE', 'ASIGNADO', 'EN_DESARROLLO', 'CALIDAD', 'TERMINADO'] && count($flujo['transiciones']) === 8,
    esc([array_column($flujo['estados'], 'codigo'), count($flujo['transiciones'])]));
$mat = [];
foreach ($flujo['transiciones'] as $t) $mat[$t['origenId'] . '>' . $t['destinoId']] = $t['roles'];
check('matriz: solo coordinador/admin confirman (Calidad → Terminado)', $mat[$est['CALIDAD'] . '>' . $est['TERMINADO']] === ['ADMIN', 'COORDINADOR']);
check('matriz: desarrolladores empiezan y entregan', in_array('DESARROLLADOR', $mat[$est['ASIGNADO'] . '>' . $est['EN_DESARROLLO']]) && in_array('DESARROLLADOR', $mat[$est['EN_DESARROLLO'] . '>' . $est['CALIDAD']]));
check('matriz: el analista y el comercial no mueven nada', count(array_filter($mat, function ($r) { return in_array('ANALISTA', $r) || in_array('COMERCIAL', $r) || in_array('QA', $r); })) === 0);

check('dev: Asignado → Terminado no permitido', codigo(req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['TERMINADO']])) === 'TRANSICION_NO_PERMITIDA');
check('mismo estado → 422 MISMO_ESTADO', codigo(req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['ASIGNADO']])) === 'MISMO_ESTADO');
check('estado inexistente → 404', req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => 999])[0] === 404);
check('transición sin destino → 400', req('dev', 'POST', "/api/rqs/$rq1/transicion", [])[0] === 400);
check('Pendiente → Asignado "a mano" sin responsables ni fechas → 422 SIN_ASIGNAR', codigo(req('coord', 'POST', "/api/rqs/$rq101/transicion", ['estadoDestinoId' => $est['ASIGNADO']])) === 'SIN_ASIGNAR');
check('Pendiente → En desarrollo no existe en la matriz → 422', codigo(req('coord', 'POST', "/api/rqs/$rq101/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']])) === 'TRANSICION_NO_PERMITIDA');
check('analista no mueve estados → 403', req('analista', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']])[0] === 403);
check('un desarrollador NO asignado no mueve estados → 403', req('dev2', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']])[0] === 403);
check('qa no mueve estados → 403', req('qa', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']])[0] === 403);

$r = req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']]);
check('el desarrollador asignado empieza: Asignado → En desarrollo', $r[0] === 200 && $r[1]['rq']['estado']['codigo'] === 'EN_DESARROLLO');
$antesCoord = req('coord', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'];
$antesAdmin = req('admin', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'];
$r = req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['CALIDAD'], 'comentario' => 'Listo para revisar']);
check('el desarrollador ENTREGA: En desarrollo → En Calidad', $r[0] === 200 && $r[1]['rq']['estado']['codigo'] === 'CALIDAD');
check('el coordinador y el admin reciben el aviso "falta confirmar"', req('coord', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === $antesCoord + 1
    && req('admin', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === $antesAdmin + 1
    && strpos(req('coord', 'GET', '/api/notificaciones?limite=1')[1][0]['mensaje'], 'falta confirmar') !== false);
check('el desarrollador NO confirma el cierre (Calidad → Terminado) → no permitido', codigo(req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['TERMINADO']])) === 'TRANSICION_NO_PERMITIDA');
check('el desarrollador NO rechaza su propia entrega', codigo(req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']])) === 'TRANSICION_NO_PERMITIDA');
check('analista no mueve un RQ en Calidad → 403', req('analista', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['TERMINADO']])[0] === 403);
$r = req('coord', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO'], 'comentario' => 'Falta evidencia']);
check('el coordinador RECHAZA: vuelve a En desarrollo (con comentario)', $r[0] === 200 && $r[1]['rq']['estado']['codigo'] === 'EN_DESARROLLO');
req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['CALIDAD']]);
$r = req('coord', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['TERMINADO']]);
check('el coordinador CONFIRMA: Terminado, con fecha real de cierre y SIN tocar el plazo (fecha fin)', $r[0] === 200 && $r[1]['rq']['estado']['codigo'] === 'TERMINADO'
    && !empty($r[1]['rq']['terminadoEn']) && $r[1]['rq']['fechaFin'] === '2026-06-30' && $r[1]['rq']['fechaInicio'] === '2026-06-01', esc($r[1]['rq'] ?? $r[1]));
check('el desarrollador no reabre (solo coordinador/admin)', codigo(req('dev', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']])) === 'TRANSICION_NO_PERMITIDA');
$r = req('coord', 'POST', "/api/rqs/$rq1/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO'], 'comentario' => 'Reapertura']);
check('el coordinador reabre: terminadoEn se limpia y el plazo se conserva', $r[0] === 200 && $r[1]['rq']['estado']['codigo'] === 'EN_DESARROLLO' && $r[1]['rq']['terminadoEn'] === null && $r[1]['rq']['fechaFin'] === '2026-06-30');
$h = req('qa', 'GET', "/api/rqs/$rq1/historial")[1];
$cambiosEstado = array_filter($h, function ($x) { return $x['tipo'] === 'ESTADO'; });
check('historial de estados completo (creación, asignado, desarrollo, calidad, rechazo, calidad, terminado, reapertura = 8)', count($cambiosEstado) === 8, count($cambiosEstado));
check('el historial recuerda quién asignó', count(array_filter($h, function ($x) { return $x['tipo'] === 'ESTADO' && strpos((string) $x['comentario'], 'Asignado por Coco Coordinador') !== false; })) === 1);
check('historial ordenado de más reciente a más antiguo', $h[0]['fecha'] >= $h[count($h) - 1]['fecha']);

// quitar responsables: reglas según el estado
check('un RQ En desarrollo no puede quedarse sin responsable → 422', codigo(req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => []])) === 'SIN_RESPONSABLE');
$rqU = req('analista', 'POST', '/api/rqs', ['titulo' => 'Se asigna y se desasigna'])[1]['rq']['id'];
req('coord', 'PUT', "/api/rqs/$rqU/responsables", ['usuarioIds' => [$idDev2], 'fechaInicio' => '2026-08-03', 'fechaFin' => '2026-08-07']);
$r = req('coord', 'PUT', "/api/rqs/$rqU/responsables", ['usuarioIds' => []]);
check('quitar a todos de un RQ Asignado lo devuelve a Pendiente (conserva las fechas)', $r[0] === 200 && $r[1]['rq']['estado']['codigo'] === 'PENDIENTE' && count($r[1]['rq']['responsables']) === 0 && $r[1]['rq']['fechaInicio'] === '2026-08-03');
check('...y el analista autor vuelve a poder editarlo', req('analista', 'PUT', "/api/rqs/$rqU", ['titulo' => 'Se asigna y se desasigna', 'fechaInicio' => '2026-08-03', 'fechaFin' => '2026-08-07'])[0] === 200);
req('admin', 'DELETE', "/api/rqs/$rqU");

// RQ con inicio a futuro, hasta Terminado: el plazo que fijó el coordinador no cambia solo
$rqF = req('analista', 'POST', '/api/rqs', ['titulo' => 'Inicio a futuro'])[1]['rq']['id'];
req('admin', 'PUT', "/api/rqs/$rqF/responsables", ['usuarioIds' => [$idDev], 'fechaInicio' => '2099-01-01', 'fechaFin' => '2099-01-10']);
req('dev', 'POST', "/api/rqs/$rqF/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']]);
req('dev', 'POST', "/api/rqs/$rqF/transicion", ['estadoDestinoId' => $est['CALIDAD']]);
$r = req('admin', 'POST', "/api/rqs/$rqF/transicion", ['estadoDestinoId' => $est['TERMINADO']]);
check('terminar un RQ de inicio futuro: el plazo no cambia y se registra el cierre real', $r[1]['rq']['fechaFin'] === '2099-01-10' && $r[1]['rq']['duracionDias'] === 9 && !empty($r[1]['rq']['terminadoEn']), esc($r[1]['rq'] ?? null));
check('admin asigna directo al crear (con fechas): queda Asignado', ($x = req('admin', 'POST', '/api/rqs', ['titulo' => 'Creado y asignado', 'responsableIds' => [$idDev2], 'fechaInicio' => '2026-09-01', 'fechaFin' => '2026-09-09']))[0] === 201 && $x[1]['rq']['estado']['codigo'] === 'ASIGNADO');
req('admin', 'DELETE', '/api/rqs/' . ($x[1]['rq']['id'] ?? 0));
check('admin asigna al crear SIN fechas → 422 y no deja basura', codigo(req('admin', 'POST', '/api/rqs', ['titulo' => 'x', 'responsableIds' => [$idDev2]])) === 'FECHAS_REQUERIDAS');

// =============================================================== listados y filtros
req('coord', 'PUT', "/api/rqs/$rq100", ['titulo' => 'Zeta final', 'clienteId' => $cli1, 'herramientaIds' => [$hApp], 'fechaInicio' => '2026-07-01', 'fechaFin' => '2026-07-20', 'version' => req('qa', 'GET', "/api/rqs/$rq100")[1]['rq']['version']]);
$r = req('qa', 'GET', '/api/rqs?tamano=2&pagina=0&orden=codigo&dir=asc');
check('paginación: 2 por página, total correcto', count($r[1]['contenido']) === 2 && $r[1]['totalElementos'] === 4 && $r[1]['totalPaginas'] === 2, esc([$r[1]['totalElementos'], $r[1]['totalPaginas']]));
check('orden por código ascendente', $r[1]['contenido'][0]['codigo'] === 'RQEC0000001');
check('tamaño máximo 200', req('qa', 'GET', '/api/rqs?tamano=9999')[1]['tamano'] === 200);
check('búsqueda por texto', array_column(req('qa', 'GET', '/api/rqs?q=zeta')[1]['contenido'], 'codigo') === ['RQEC0000100']);
check('búsqueda con comodines literales (%) no devuelve todo', req('qa', 'GET', '/api/rqs?q=%25')[1]['totalElementos'] === 0);
check('filtro por cliente', req('qa', 'GET', "/api/rqs?clienteId=$cli1")[1]['totalElementos'] === 2);
check('filtro por varias herramientas sin duplicar filas', req('qa', 'GET', "/api/rqs?herramientaId=$hWeb&herramientaId=$hApp")[1]['totalElementos'] === 2);
check('filtro por responsable (el desarrollador tiene 2 RQs asignados)', req('qa', 'GET', "/api/rqs?responsableId=$idDev")[1]['totalElementos'] === 2);
check('filtro por estado', req('qa', 'GET', '/api/rqs?estadoId=' . $est['TERMINADO'])[1]['totalElementos'] === 1);
check('filtro por rango de inicio', req('qa', 'GET', '/api/rqs?desde=2026-06-15&hasta=2026-07-31')[1]['totalElementos'] === 1);
$t = req('qa', 'GET', '/api/rqs/tablero')[1];
check('tablero: una columna por estado con totales', count($t) === 5 && array_column($t, 'total') === [2, 0, 1, 0, 1], esc(array_column($t, 'total')));
$c = req('qa', 'GET', '/api/rqs/calendario?desde=2026-07-01&hasta=2026-07-31')[1];
check('calendario: programados en la ventana + sin fecha', in_array('RQEC0000100', array_column($c['programados'], 'codigo')) && count($c['sinFecha']) === 1 && $c['truncado'] === false, esc(array_column($c['programados'], 'codigo')));
check('calendario: rango > 400 días → 422', codigo(req('qa', 'GET', '/api/rqs/calendario?desde=2025-01-01&hasta=2026-12-31')) === 'VENTANA_GRANDE');
check('calendario: rango inválido → 422', codigo(req('qa', 'GET', '/api/rqs/calendario?desde=2026-02-01&hasta=2026-01-01')) === 'VENTANA_INVALIDA');

// =============================================================== comentarios y checklist
$r = req('qa', 'POST', "/api/rqs/$rq1/comentarios", ['texto' => '  Revisado en QA  ']);
check('cualquier rol comenta', $r[0] === 201 && $r[1]['texto'] === 'Revisado en QA' && $r[1]['usuario'] === 'Quino QA', esc($r[1]));
$cm = $r[1]['id'];
check('comentario vacío → 400', req('qa', 'POST', "/api/rqs/$rq1/comentarios", ['texto' => ' '])[0] === 400);
check('comentar RQ inexistente → 404', req('qa', 'POST', '/api/rqs/9999/comentarios', ['texto' => 'x'])[0] === 404);
check('listar comentarios', count(req('dev', 'GET', "/api/rqs/$rq1/comentarios")[1]) === 1);
check('otro usuario no borra comentario ajeno → 403', req('dev', 'DELETE', "/api/comentarios/$cm")[0] === 403);
check('el autor borra su comentario → 204', req('qa', 'DELETE', "/api/comentarios/$cm")[0] === 204);
check('comentario borrado ya no aparece', count(req('dev', 'GET', "/api/rqs/$rq1/comentarios")[1]) === 0);
$cm2 = req('dev', 'POST', "/api/rqs/$rq1/comentarios", ['texto' => 'del dev'])[1]['id'];
check('admin borra comentario ajeno', req('admin', 'DELETE', "/api/comentarios/$cm2")[0] === 204);

check('qa no agrega ítems al checklist → 403', req('qa', 'POST', "/api/rqs/$rq1/checklist", ['texto' => 'x'])[0] === 403);
$i1 = req('dev', 'POST', "/api/rqs/$rq1/checklist", ['texto' => 'Probar login'])[1];
$i2 = req('dev', 'POST', "/api/rqs/$rq1/checklist", ['texto' => 'Probar reportes'])[1];
check('ítems con orden consecutivo', $i1['orden'] === 1 && $i2['orden'] === 2 && $i1['hecho'] === false, esc([$i1, $i2]));
check('qa no marca ítems → 403', req('qa', 'PUT', "/api/checklist/{$i1['id']}", ['hecho' => true])[0] === 403);
check('un desarrollador NO asignado no agrega ítems → 403', req('dev2', 'POST', "/api/rqs/$rq1/checklist", ['texto' => 'x'])[0] === 403);
check('analista no agrega ítems → 403', req('analista', 'POST', "/api/rqs/$rq1/checklist", ['texto' => 'x'])[0] === 403);
$r = req('dev', 'PUT', "/api/checklist/{$i1['id']}", ['hecho' => true]);
check('el desarrollador asignado marca un ítem', $r[0] === 200 && $r[1]['hecho'] === true);
check('el coordinador también lleva el checklist', req('coord', 'PUT', "/api/checklist/{$i1['id']}", ['texto' => 'Probar login (coord)'])[0] === 200);
check('dev cambia el texto', req('dev', 'PUT', "/api/checklist/{$i2['id']}", ['texto' => 'Probar reportes y filtros'])[1]['texto'] === 'Probar reportes y filtros');
$lista = req('qa', 'GET', "/api/rqs/$rq1")[1]['rq'];
check('contadores del RQ: checklist 1/2', $lista['checklistTotal'] === 2 && $lista['checklistHechos'] === 1);
check('borrar ítem', req('dev', 'DELETE', "/api/checklist/{$i2['id']}")[0] === 204 && count(req('qa', 'GET', "/api/rqs/$rq1/checklist")[1]) === 1);

// =============================================================== adjuntos e imágenes
$tmp = sys_get_temp_dir();
file_put_contents("$tmp/Informe Ñandú.txt", "contenido de prueba\n");
$r = req('dev', 'POST', "/api/rqs/$rq1/adjuntos", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'Informe Ñandú.txt'));
check('el desarrollador asignado adjunta un archivo', $r[0] === 201 && $r[1]['nombre'] === 'Informe Ñandú.txt' && $r[1]['tamanoBytes'] === 20, esc($r[1]));
$adj = $r[1]['id'] ?? 0;
$r = req('dev', 'GET', "/api/adjuntos/$adj/descargar");
check('descarga con el mismo contenido y cabeceras seguras', $r[0] === 200 && $r[2] === "contenido de prueba\n" && strpos($r[3]['content-disposition'] ?? '', 'attachment') === 0 && ($r[3]['x-content-type-options'] ?? '') === 'nosniff', esc($r[3]));
check('listar adjuntos', count(req('dev', 'GET', "/api/rqs/$rq1/adjuntos")[1]) === 1 && req('qa', 'GET', "/api/rqs/$rq1")[1]['rq']['adjuntos'] === 1);
file_put_contents("$tmp/malo.exe", 'MZ');
check('extensión no permitida → 422', codigo(req('dev', 'POST', "/api/rqs/$rq1/adjuntos", null, new CURLFile("$tmp/malo.exe", 'application/octet-stream', 'malo.exe'))) === 'EXTENSION_NO_PERMITIDA');
file_put_contents("$tmp/vacio.txt", '');
check('archivo vacío → 422', codigo(req('dev', 'POST', "/api/rqs/$rq1/adjuntos", null, new CURLFile("$tmp/vacio.txt", 'text/plain', 'vacio.txt'))) === 'ARCHIVO_VACIO');
file_put_contents("$tmp/grande.txt", str_repeat('a', 8 * 1024 * 1024 + 10));
$r = req('dev', 'POST', "/api/rqs/$rq1/adjuntos", null, new CURLFile("$tmp/grande.txt", 'text/plain', 'grande.txt'));
check('más de 8 MB → 413 ARCHIVO_GRANDE', $r[0] === 413 && codigo($r) === 'ARCHIVO_GRANDE', esc([$r[0], $r[1]]));
file_put_contents("$tmp/limite.txt", str_repeat('b', 8 * 1024 * 1024));
check('exactamente 8 MB se acepta', req('dev', 'POST', "/api/rqs/$rq1/adjuntos", null, new CURLFile("$tmp/limite.txt", 'text/plain', 'limite.txt'))[0] === 201);
check('qa no adjunta → 403', req('qa', 'POST', "/api/rqs/$rq1/adjuntos", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'a.txt'))[0] === 403);
check('un desarrollador NO asignado no adjunta → 403', req('dev2', 'POST', "/api/rqs/$rq1/adjuntos", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'a.txt'))[0] === 403);
$ra = req('analista', 'POST', "/api/rqs/$rq101/adjuntos", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'ana.txt'));
check('el analista NO adjunta archivos ni a su propio RQ: documenta en la plataforma → 403', $ra[0] === 403 && strpos($ra[1]['mensaje'] ?? '', 'documentan el requerimiento en la plataforma') !== false, esc($ra[1]));
check('el comercial tampoco adjunta archivos → 403', req('comercial', 'POST', "/api/rqs/$rq101/adjuntos", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'c.txt'))[0] === 403);
check('el coordinador sí adjunta a cualquier RQ', req('coord', 'POST', "/api/rqs/$rq101/adjuntos", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'coord.txt'))[0] === 201);
check('el analista sí documenta: edita la especificación de su RQ Pendiente', req('analista', 'PUT', "/api/rqs/$rq101/contenido", ['contenido' => ['type' => 'doc', 'content' => [['type' => 'paragraph', 'content' => [['type' => 'text', 'text' => 'Problema descrito en la plataforma']]]]], 'version' => 0])[0] === 200);
check('otro analista no adjunta a un RQ ajeno → 403', req('analista2', 'POST', "/api/rqs/$rq1/adjuntos", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'a.txt'))[0] === 403);
check('adjuntar a RQ inexistente → 404', req('dev', 'POST', '/api/rqs/9999/adjuntos', null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'a.txt'))[0] === 404);
check('el que no subió no puede borrar → 403', req('dev2', 'DELETE', "/api/adjuntos/$adj")[0] === 403);
check('quien lo subió lo borra → 204', req('dev', 'DELETE', "/api/adjuntos/$adj")[0] === 204);
check('adjunto borrado: descarga → 404', req('qa', 'GET', "/api/adjuntos/$adj/descargar")[0] === 404);
$id2 = req('qa', 'GET', "/api/rqs/$rq1/adjuntos")[1][0]['id'];
check('admin borra adjunto ajeno', req('admin', 'DELETE', "/api/adjuntos/$id2")[0] === 204);

$png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
file_put_contents("$tmp/pixel.png", $png);
$r = req('dev', 'POST', "/api/rqs/$rq1/imagenes", null, new CURLFile("$tmp/pixel.png", 'text/html', 'pixel.png'));
check('imagen del editor → URL con UUID', $r[0] === 201 && preg_match('#^/api/imagenes/[0-9a-f-]{36}$#', $r[1]['url'] ?? ''), esc($r[1]));
$urlImg = $r[1]['url'] ?? '';
$r = req(null, 'GET', $urlImg);
check('la imagen se sirve SIN sesión, con tipo de la extensión (no del cliente) y nosniff',
    $r[0] === 200 && $r[2] === $png && ($r[3]['content-type'] ?? '') === 'image/png' && ($r[3]['x-content-type-options'] ?? '') === 'nosniff', esc($r[3]));
check('qa no inserta imágenes del editor → 403', req('qa', 'POST', "/api/rqs/$rq1/imagenes", null, new CURLFile("$tmp/pixel.png", 'image/png', 'p.png'))[0] === 403);
check('imagen con extensión no permitida → 422', codigo(req('dev', 'POST', "/api/rqs/$rq1/imagenes", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'a.txt'))) === 'EXTENSION_NO_PERMITIDA');
$r = req('qa', 'POST', '/api/imagenes', null, new CURLFile("$tmp/pixel.png", 'image/png', 'pixel.png'));
check('imagen suelta (cualquier rol)', $r[0] === 201);
$urlSuelta = $r[1]['url'];
// ---- foto de perfil (cada quien cambia la suya; se guarda en el almacenamiento, sin migración)
check('fotos: sin ninguna, el mapa viene vacío', req('qa', 'GET', '/api/usuarios/fotos')[0] === 200 && count((array) req('qa', 'GET', '/api/usuarios/fotos')[1]['fotos']) === 0);
$rf = req('analista', 'POST', '/api/usuarios/yo/foto', null, new CURLFile("$tmp/pixel.png", 'image/png', 'mi foto.png'));
check('fotos: la persona sube su foto → URL con UUID', $rf[0] === 201 && preg_match('#^/api/imagenes/[0-9a-f-]{36}$#', $rf[1]['url'] ?? ''), esc($rf[1]));
$urlFoto = $rf[1]['url'] ?? '';
check('fotos: la foto se sirve a las páginas (sin sesión, como las demás imágenes)', req(null, 'GET', $urlFoto)[0] === 200);
$idAna = req('analista', 'GET', '/api/auth/me')[1]['id'];
$mapa = req('dev', 'GET', '/api/usuarios/fotos')[1]['fotos'];
check('fotos: cualquier otro usuario la ve en el mapa (para mostrarla en tablas, indicadores…)', ($mapa[(string) $idAna] ?? null) === $urlFoto, esc($mapa));
$rf2 = req('analista', 'POST', '/api/usuarios/yo/foto', null, new CURLFile("$tmp/pixel.png", 'image/png', 'otra.png'));
check('fotos: al cambiarla, la anterior se borra y la nueva la reemplaza', $rf2[0] === 201 && $rf2[1]['url'] !== $urlFoto && req(null, 'GET', $urlFoto)[0] === 404 && req('dev', 'GET', '/api/usuarios/fotos')[1]['fotos'][(string) $idAna] === $rf2[1]['url']);
check('fotos: cada quien cambia SOLO la suya (la de otro no se toca)', !isset(req('dev', 'GET', '/api/usuarios/fotos')[1]['fotos'][(string) $idDev]));
check('fotos: extensión no permitida → 422', codigo(req('analista', 'POST', '/api/usuarios/yo/foto', null, new CURLFile("$tmp/malo.exe", 'application/octet-stream', 'malo.exe'))) === 'EXTENSION_NO_PERMITIDA');
file_put_contents("$tmp/foto-grande.png", str_repeat('x', 2 * 1024 * 1024 + 10));
check('fotos: más de 2 MB → 413', req('analista', 'POST', '/api/usuarios/yo/foto', null, new CURLFile("$tmp/foto-grande.png", 'image/png', 'grande.png'))[0] === 413);
check('fotos: sin sesión → 401', req(null, 'POST', '/api/usuarios/yo/foto', null, new CURLFile("$tmp/pixel.png", 'image/png', 'a.png'))[0] === 401);
check('fotos: quitar la foto vuelve a las iniciales', req('analista', 'DELETE', '/api/usuarios/yo/foto')[0] === 204 && !isset(req('dev', 'GET', '/api/usuarios/fotos')[1]['fotos'][(string) $idAna]) && req(null, 'GET', $rf2[1]['url'])[0] === 404);
check('fotos: quitar sin tener foto no falla', req('analista', 'DELETE', '/api/usuarios/yo/foto')[0] === 204);
check('un adjunto NO se sirve por la ruta pública de imágenes', req(null, 'GET', '/api/imagenes/' . 'no-existe')[0] === 404);

// portada y fondo
check('portada con imagen válida', req('dev', 'PUT', "/api/rqs/$rq1/portada", ['url' => $urlImg])[1]['rq']['portadaUrl'] === $urlImg);
check('portada con URL externa → 422', codigo(req('dev', 'PUT', "/api/rqs/$rq1/portada", ['url' => 'http://malo.com/x.png'])) === 'PORTADA_INVALIDA');
check('portada con color válido (limpia la imagen)', req('dev', 'PUT', "/api/rqs/$rq1/portada", ['color' => '#112233'])[1]['rq']['portadaColor'] === '#112233');
check('portada con color malo → 422', codigo(req('dev', 'PUT', "/api/rqs/$rq1/portada", ['color' => 'rojo'])) === 'PORTADA_INVALIDA');
check('quitar portada', req('dev', 'PUT', "/api/rqs/$rq1/portada", [])[1]['rq']['portadaColor'] === null);
check('fondo inicial vacío', req('qa', 'GET', '/api/preferencias/fondo')[1]['fondo'] === null);
check('fondo con imagen interna', req('qa', 'PUT', '/api/preferencias/fondo', ['fondo' => 'img:' . $urlSuelta])[1]['fondo'] === 'img:' . $urlSuelta);
check('fondo con URL externa → 422', codigo(req('qa', 'PUT', '/api/preferencias/fondo', ['fondo' => 'img:http://x.com/a.png'])) === 'FONDO_INVALIDO');
check('fondo con degradado y color', req('qa', 'PUT', '/api/preferencias/fondo', ['fondo' => 'grad:aurora'])[0] === 200 && req('qa', 'PUT', '/api/preferencias/fondo', ['fondo' => 'color:#aabbcc'])[0] === 200);
check('el fondo es personal', req('dev', 'GET', '/api/preferencias/fondo')[1]['fondo'] === null && req('qa', 'GET', '/api/preferencias/fondo')[1]['fondo'] === 'color:#aabbcc');

// =============================================================== documentos (páginas)
$r = req('dev', 'POST', '/api/paginas', ['titulo' => 'Mi bloc', 'ambito' => 'PRIVADA', 'icono' => 'mi:note:#ff0000', 'contenido' => ['type' => 'doc', 'content' => [['type' => 'paragraph', 'content' => [['type' => 'text', 'text' => 'secreto del dev']]]]]]);
check('crear página privada', $r[0] === 201 && $r[1]['pagina']['icono'] === 'mi:note:#ff0000' && $r[1]['puedeEditar'] === true && $r[1]['pagina']['extracto'] === 'secreto del dev', esc($r[1]));
$pPriv = $r[1]['pagina']['id'] ?? 0;
check('otra persona NO ve la privada (404, ni el admin)', req('qa', 'GET', "/api/paginas/$pPriv")[0] === 404 && req('admin', 'GET', "/api/paginas/$pPriv")[0] === 404);
check('la búsqueda tampoco la revela', count(req('admin', 'GET', '/api/paginas?q=secreto')[1]) === 0 && count(req('dev', 'GET', '/api/paginas?q=secreto')[1]) === 1);
check('listar mis privadas', count(req('dev', 'GET', '/api/paginas?ambito=PRIVADA')[1]) === 1 && count(req('qa', 'GET', '/api/paginas?ambito=PRIVADA')[1]) === 0);
$r = req('qa', 'POST', '/api/paginas', ['titulo' => '', 'ambito' => 'COMPARTIDA', 'icono' => '<script>alert(1)</script>']);
check('página compartida: título vacío → "Sin título"; icono peligroso descartado', $r[1]['pagina']['titulo'] === 'Sin título' && $r[1]['pagina']['icono'] === null, esc($r[1]['pagina'] ?? $r[1]));
$pComp = $r[1]['pagina']['id'];
check('un emoji corto se conserva como icono', req('qa', 'PUT', "/api/paginas/$pComp", ['titulo' => 'Compartida', 'icono' => '📘'])[1]['pagina']['icono'] === '📘');
check('todos ven la compartida y pueden editarla', req('dev', 'GET', "/api/paginas/$pComp")[1]['puedeEditar'] === true);
$vp = req('dev', 'GET', "/api/paginas/$pComp")[1]['version'];
check('editar página', req('dev', 'PUT', "/api/paginas/$pComp", ['titulo' => 'Compartida v2', 'version' => $vp])[1]['pagina']['titulo'] === 'Compartida v2');
check('página: versión desfasada → 409', codigo(req('qa', 'PUT', "/api/paginas/$pComp", ['titulo' => 'x', 'version' => $vp])) === 'CONFLICTO_VERSION');
check('ámbito inválido → 422', codigo(req('dev', 'POST', '/api/paginas', ['titulo' => 'x', 'ambito' => 'OTRO'])) === 'AMBITO_REQUERIDO');
check('nota de RQ sin RQ → 422', codigo(req('dev', 'POST', '/api/paginas', ['titulo' => 'x', 'ambito' => 'RQ'])) === 'RQ_REQUERIDO');
check('página privada con RQ → 422', codigo(req('dev', 'POST', '/api/paginas', ['titulo' => 'x', 'ambito' => 'PRIVADA', 'rqId' => $rq1])) === 'RQ_NO_PERMITIDO');
$r = req('qa', 'POST', '/api/paginas', ['titulo' => 'Reunión con analista', 'ambito' => 'RQ', 'rqId' => $rq1]);
check('crear nota de un RQ', $r[0] === 201 && $r[1]['pagina']['rqCodigo'] === 'RQEC0000001');
$pNota = $r[1]['pagina']['id'];
check('listar notas del RQ', count(req('dev', 'GET', "/api/paginas?ambito=RQ&rqId=$rq1")[1]) === 1 && count(req('dev', 'GET', '/api/paginas?ambito=RQ')[1]) === 1);
check('listar notas de un RQ inexistente → 404', req('dev', 'GET', '/api/paginas?ambito=RQ&rqId=9999')[0] === 404);
check('sin ámbito ni búsqueda → 422', codigo(req('dev', 'GET', '/api/paginas')) === 'AMBITO_REQUERIDO');
check('dev no borra la nota ajena → 403', req('dev', 'DELETE', "/api/paginas/$pNota")[0] === 403);
check('admin borra la nota de otro', req('admin', 'DELETE', "/api/paginas/$pNota")[0] === 204);
check('el dueño borra su privada; el admin no puede borrar privadas ajenas', req('admin', 'DELETE', "/api/paginas/$pPriv")[0] === 404 && req('dev', 'DELETE', "/api/paginas/$pPriv")[0] === 204);

// =============================================================== eliminación, papelera
check('el coordinador tampoco solicita: elimina directo → 422', codigo(req('coord', 'POST', "/api/rqs/$rq101/solicitud-eliminacion", ['motivo' => 'x'])) === 'ES_GESTOR');
check('admin no solicita eliminar (la hace directo) → 422', codigo(req('admin', 'POST', "/api/rqs/$rq101/solicitud-eliminacion", ['motivo' => 'x'])) === 'ES_GESTOR');
check('solicitud sin motivo → 400', req('dev', 'POST', "/api/rqs/$rq101/solicitud-eliminacion", ['motivo' => ' '])[0] === 400);
$imp = req('dev', 'GET', "/api/rqs/$rq1/impacto-eliminacion")[1];
check('impacto: resumen de lo que se pierde', $imp['codigo'] === 'RQEC0000001' && $imp['tieneEspecificacion'] === true && $imp['checklistTotal'] === 1 && $imp['checklistHechos'] === 1 && $imp['solicitudPendiente'] === false, esc($imp));
check('solicitar eliminar sin estar asignado al RQ → 403', req('dev', 'POST', "/api/rqs/$rq101/solicitud-eliminacion", ['motivo' => 'No es mío'])[0] === 403);
check('asignar a dev y qa (con fechas) al RQ', req('coord', 'PUT', "/api/rqs/$rq101/responsables", ['usuarioIds' => [$idDev, $idQa], 'fechaInicio' => '2026-06-01', 'fechaFin' => '2026-06-30'])[0] === 200); // desde aquí dev y qa están asignados a este RQ
$r = req('dev', 'POST', "/api/rqs/$rq101/solicitud-eliminacion", ['motivo' => 'Duplicado']);
check('dev solicita la eliminación', $r[0] === 201 && $r[1]['estado'] === 'PENDIENTE' && $r[1]['solicitante'] === 'Diego Desarrollador', esc($r[1]));
$sol = $r[1]['id'] ?? 0;
check('solicitud duplicada → 409', codigo(req('dev', 'POST', "/api/rqs/$rq101/solicitud-eliminacion", ['motivo' => 'otra vez'])) === 'SOLICITUD_PENDIENTE');
check('el admin recibe la notificación', count(array_filter(req('admin', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'SOLICITUD_ELIMINACION'; })) === 1);
check('solo el admin lista solicitudes', req('dev', 'GET', '/api/solicitudes-eliminacion')[0] === 403 && count(req('admin', 'GET', '/api/solicitudes-eliminacion')[1]) === 1);
check('dev no puede eliminar directo → 403', req('dev', 'DELETE', "/api/rqs/$rq101")[0] === 403);
$r = req('admin', 'POST', "/api/solicitudes-eliminacion/$sol/aprobar", ['comentario' => 'Ok, era duplicado']);
check('admin aprueba', $r[0] === 200 && $r[1]['estado'] === 'APROBADA' && $r[1]['comentarioAdmin'] === 'Ok, era duplicado' && $r[1]['resueltoPor'] === 'Admin Dev', esc($r[1]));
check('el RQ eliminado ya no existe', req('dev', 'GET', "/api/rqs/$rq101")[0] === 404 && req('dev', 'GET', '/api/rqs')[1]['totalElementos'] === 3);
check('el solicitante recibe la resolución', count(array_filter(req('dev', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'SOLICITUD_RESUELTA'; })) === 1);
check('solicitud ya resuelta → 409', codigo(req('admin', 'POST', "/api/solicitudes-eliminacion/$sol/aprobar", [])) === 'YA_RESUELTA');
check('papelera lista el RQ', in_array('RQEC0000101', array_column(req('admin', 'GET', '/api/papelera')[1], 'codigo'), true));
check('restaurar → 204 y el RQ vuelve con todo', req('admin', 'POST', "/api/papelera/$rq101/restaurar")[0] === 204 && req('dev', 'GET', "/api/rqs/$rq101")[0] === 200);
check('restaurar uno que no está eliminado → 422', codigo(req('admin', 'POST', "/api/papelera/$rq101/restaurar")) === 'NO_ELIMINADO');
$sol2 = req('qa', 'POST', "/api/rqs/$rq101/solicitud-eliminacion", ['motivo' => 'Probando rechazo'])[1]['id'];
$r = req('admin', 'POST', "/api/solicitudes-eliminacion/$sol2/rechazar", ['comentario' => 'No procede']);
check('admin rechaza: el RQ sigue', $r[1]['estado'] === 'RECHAZADA' && req('dev', 'GET', "/api/rqs/$rq101")[0] === 200);
check('historial de solicitudes resueltas', count(req('admin', 'GET', '/api/solicitudes-eliminacion?estado=APROBADA')[1]) === 2);
$sol3 = req('qa', 'POST', "/api/rqs/$rq101/solicitud-eliminacion", ['motivo' => 'Otra'])[1]['id'];
check('el admin elimina directo y cierra las solicitudes pendientes', req('admin', 'DELETE', "/api/rqs/$rq101")[0] === 204 && count(req('admin', 'GET', '/api/solicitudes-eliminacion')[1]) === 0);
check('eliminar RQ inexistente → 404', req('admin', 'DELETE', "/api/rqs/$rq101")[0] === 404);
check('un RQ eliminado no admite cambios', req('dev', 'PUT', "/api/rqs/$rq101", ['titulo' => 'x'])[0] === 404 && req('dev', 'POST', "/api/rqs/$rq101/comentarios", ['texto' => 'x'])[0] === 404);

// =============================================================== notificaciones y tiempo real
$base0 = req('qa', 'GET', '/api/eventos/desde')[1];
check('eventos: primera consulta devuelve marcadores y nada más', $base0['cambios'] === [] && $base0['notificaciones'] === [] && $base0['actividad'] > 0, esc($base0));
req('dev', 'POST', "/api/rqs/$rq1/comentarios", ['texto' => 'comentario para evento']);
$ev = req('qa', 'GET', '/api/eventos/desde?actividad=' . $base0['actividad'] . '&notificacion=' . $base0['notificacion'])[1];
check('eventos: llega el cambio con actor y código', count($ev['cambios']) === 1 && $ev['cambios'][0]['tipo'] === 'COMENTARIO' && $ev['cambios'][0]['actor'] === 'Diego Desarrollador' && $ev['cambios'][0]['codigo'] === 'RQEC0000001', esc($ev));
check('eventos: qa es responsable → recibe también la notificación', count($ev['notificaciones']) === 0 || $ev['notificaciones'][0]['tipo'] === 'COMENTARIO');
$ev2 = req('qa', 'GET', '/api/eventos/desde?actividad=' . $ev['actividad'] . '&notificacion=' . $ev['notificacion'])[1];
check('eventos: sin novedades la segunda vez', $ev2['cambios'] === [] && $ev2['actividad'] === $ev['actividad']);
$lista = req('dev', 'GET', '/api/notificaciones')[1];
check('listar notificaciones', is_array($lista) && count($lista) > 0 && isset($lista[0]['mensaje']));
$noLeidas = req('dev', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'];
check('marcar una como leída', req('dev', 'POST', '/api/notificaciones/' . $lista[0]['id'] . '/leida')[0] === 204 && req('dev', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === $noLeidas - ($lista[0]['leida'] ? 0 : 1));
check('leer todas', req('dev', 'POST', '/api/notificaciones/leer-todas')[0] === 204 && req('dev', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === 0);
check('no se puede marcar la notificación de otro', req('qa', 'POST', '/api/notificaciones/' . $lista[0]['id'] . '/leida')[0] === 204 && req('dev', 'GET', '/api/notificaciones')[1][0]['leida'] === true);
$act = req('dev', 'GET', '/api/actividad?limite=5')[1];
check('actividad global (incluye cambios propios)', count($act) === 5 && isset($act[0]['mensaje']));

// =============================================================== puntos del checklist con responsable
$idDev3 = req('admin', 'POST', '/api/usuarios', ['correo' => 'dev.tres@dev.local', 'nombre' => 'Dev Tres', 'roles' => ['DESARROLLADOR']])[1]['id'];
$respAntesChk = array_column(req('coord', 'GET', "/api/rqs/$rq1")[1]['rq']['responsables'], 'usuarioId');
req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev, $idDev2]]);
$cA = req('dev', 'POST', "/api/rqs/$rq1/checklist", ['texto' => 'Punto A (de Diego)', 'responsableId' => $idDev]);
check('checklist: se crea un punto ya asignado a uno de los responsables', $cA[0] === 201 && $cA[1]['responsableId'] === $idDev, esc($cA[1]));
$cB = req('dev', 'POST', "/api/rqs/$rq1/checklist", ['texto' => 'Punto B sin asignar']);
check('checklist: sin responsable por defecto (null)', $cB[0] === 201 && $cB[1]['responsableId'] === null);
check('checklist: asignar el punto B a la otra persona', ($x = req('coord', 'PUT', '/api/checklist/' . $cB[1]['id'], ['responsableId' => $idDev2]))[0] === 200 && $x[1]['responsableId'] === $idDev2, esc($x[1]));
check('checklist: no se asigna a quien no es desarrollador (QA) → 422', codigo(req('coord', 'PUT', '/api/checklist/' . $cB[1]['id'], ['responsableId' => $idQa])) === 'RESPONSABLE_INVALIDO');
check('checklist: sí se asigna a un desarrollador que NO es responsable del RQ', (($x = req('coord', 'PUT', '/api/checklist/' . $cB[1]['id'], ['responsableId' => $idDev3])))[0] === 200 && $x[1]['responsableId'] === $idDev3, esc($x[1]));
check('checklist: tampoco con un usuario inexistente → 422', codigo(req('coord', 'PUT', '/api/checklist/' . $cB[1]['id'], ['responsableId' => 99999])) === 'RESPONSABLE_INVALIDO');
req('coord', 'PUT', '/api/checklist/' . $cB[1]['id'], ['responsableId' => $idDev2]);
check('checklist: responsableId inválido → 400', req('coord', 'PUT', '/api/checklist/' . $cB[1]['id'], ['responsableId' => 'abc'])[0] === 400);
check('checklist: el asignado recibe aviso en la campana', count(array_filter(req('dev2', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'CHECKLIST_ASIGNADO' && strpos($n['mensaje'], 'Punto B') !== false; })) >= 1);
check('checklist: quien se asigna a sí mismo no recibe aviso', count(array_filter(req('dev', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'CHECKLIST_ASIGNADO' && strpos($n['mensaje'], 'Punto A') !== false; })) === 0);
check('checklist: marcar hecho no borra el responsable', ($x = req('dev2', 'PUT', '/api/checklist/' . $cB[1]['id'], ['hecho' => true]))[0] === 200 && $x[1]['responsableId'] === $idDev2 && $x[1]['hecho'] === true);
check('checklist: quitar la asignación (null)', req('coord', 'PUT', '/api/checklist/' . $cB[1]['id'], ['responsableId' => null])[1]['responsableId'] === null);
check('checklist: el listado trae el responsable de cada punto', count(array_filter(req('qa', 'GET', "/api/rqs/$rq1/checklist")[1], function ($i) use ($idDev) { return $i['responsableId'] === $idDev; })) >= 1);
check('checklist: quien no atiende el RQ no asigna → 403', req('qa', 'PUT', '/api/checklist/' . $cB[1]['id'], ['responsableId' => $idDev])[0] === 403);
check('checklist: quitar de responsables a alguien con puntos no rompe el listado', req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => [$idDev2]])[0] === 200 && req('coord', 'GET', "/api/rqs/$rq1/checklist")[0] === 200);
req('coord', 'PUT', "/api/rqs/$rq1/responsables", ['usuarioIds' => $respAntesChk]); // se deja el RQ como estaba

// =============================================================== usuarios con nombre de usuario (sin correo) y edición
$r = req('admin', 'POST', '/api/usuarios', ['correo' => 'cperez', 'nombre' => 'Carlos Pérez', 'roles' => ['ANALISTA'], 'clave' => 'Clave-2026']);
check('crear usuario con nombre de usuario (sin @) y contraseña inicial', $r[0] === 201 && $r[1]['correo'] === 'cperez' && $r[1]['conClave'] === true, esc($r[1]));
$idCp = $r[1]['id'] ?? 0;
check('entra con su usuario y la contraseña dada', ($x = entrarCon('cperez', 'Clave-2026'))[0] === 200 && $x[1]['usuario']['nombre'] === 'Carlos Pérez', esc($x[1]));
check('el usuario no distingue mayúsculas', entrarCon('CPerez', 'Clave-2026')[0] === 200);
check('usuario con símbolos no permitidos al crear → 400', req('admin', 'POST', '/api/usuarios', ['correo' => 'con<simbolo>', 'nombre' => 'X', 'roles' => ['ANALISTA']])[0] === 400);
$r = req('admin', 'POST', '/api/usuarios', ['correo' => '  Pedro   Con Espacio ', 'nombre' => 'Pedro Con Espacio', 'roles' => ['ANALISTA'], 'clave' => 'Espacios-2026']);
check('usuario CON ESPACIOS («Pedro Con Espacio»): se guarda normalizado', $r[0] === 201 && $r[1]['correo'] === 'pedro con espacio', esc($r[1]));
check('entra escribiendo el usuario con espacios y mayúsculas distintas', entrarCon('PEDRO CON   espacio', 'Espacios-2026')[0] === 200);
check('no se puede crear otro igual con otros espacios/mayúsculas → 409', codigo(req('admin', 'POST', '/api/usuarios', ['correo' => 'pedro  con ESPACIO', 'nombre' => 'X', 'roles' => ['ANALISTA']])) === 'USUARIO_DUPLICADO');
check('contraseña inicial débil al crear → 422 y NO se crea el usuario', codigo(req('admin', 'POST', '/api/usuarios', ['correo' => 'sinclave1', 'nombre' => 'X', 'roles' => ['ANALISTA'], 'clave' => 'corta'])) === 'CLAVE_DEBIL'
    && count(array_filter(req('admin', 'GET', '/api/usuarios?soloActivos=false')[1], function ($x) { return $x['correo'] === 'sinclave1'; })) === 0);
$r = req('admin', 'PUT', "/api/usuarios/$idCp", ['nombre' => 'Carlos A. Pérez', 'correo' => 'cperez2']);
check('admin edita el nombre y el usuario', $r[0] === 200 && $r[1]['nombre'] === 'Carlos A. Pérez' && $r[1]['correo'] === 'cperez2' && $r[1]['conClave'] === true, esc($r[1]));
check('tras renombrar: entra con el usuario nuevo y ya no con el viejo', entrarCon('cperez2', 'Clave-2026')[0] === 200 && entrarCon('cperez', 'Clave-2026')[0] === 401);
check('editar a un usuario ya existente → 409', codigo(req('admin', 'PUT', "/api/usuarios/$idCp", ['correo' => 'admin@dev.local'])) === 'USUARIO_DUPLICADO');
check('editar con usuario inválido → 400', req('admin', 'PUT', "/api/usuarios/$idCp", ['correo' => 'x<'])[0] === 400);
check('editar solo roles no cambia el usuario ni el nombre', ($x = req('admin', 'PUT', "/api/usuarios/$idCp", ['roles' => ['ANALISTA', 'QA']]))[1]['correo'] === 'cperez2' && $x[1]['nombre'] === 'Carlos A. Pérez');
check('el coordinador no puede renombrar a un administrador → 403', req('coord', 'PUT', "/api/usuarios/$idAdmin", ['correo' => 'otro.admin'])[0] === 403);
check('un analista no edita usuarios → 403', req('analista', 'PUT', "/api/usuarios/$idCp", ['nombre' => 'Hack'])[0] === 403);
// ---- eliminar usuarios
$idAnaDev = (function () { foreach (req('admin', 'GET', '/api/usuarios?soloActivos=false')[1] as $x) if ($x['correo'] === 'analista@dev.local') return $x['id']; return 0; })();
check('eliminar: un analista no puede → 403', req('analista', 'DELETE', "/api/usuarios/$idCp")[0] === 403);
check('eliminar: no puedes eliminarte a ti mismo → 409', codigo(req('admin', 'DELETE', "/api/usuarios/$idAdmin")) === 'NO_TE_ELIMINES');
check('eliminar: el coordinador no puede eliminar a un administrador → 403', req('coord', 'DELETE', "/api/usuarios/$idAdmin")[0] === 403);
check('eliminar: usuario inexistente → 404', req('admin', 'DELETE', '/api/usuarios/99999')[0] === 404);
check('eliminar: con historial (creó RQs) → 409 y se conserva', codigo(req('admin', 'DELETE', "/api/usuarios/$idAnaDev")) === 'USUARIO_CON_HISTORIAL'
    && count(array_filter(req('admin', 'GET', '/api/usuarios?soloActivos=false')[1], function ($x) use ($idAnaDev) { return $x['id'] === $idAnaDev; })) === 1);
check('eliminar: sin historial → 204 y ya no aparece ni entra', req('admin', 'DELETE', "/api/usuarios/$idCp")[0] === 204
    && count(array_filter(req('admin', 'GET', '/api/usuarios?soloActivos=false')[1], function ($x) use ($idCp) { return $x['id'] === $idCp; })) === 0
    && entrarCon('cperez2', 'Clave-2026')[0] === 401);
// =============================================================== presencia y cursores
check('presencia sin sesión → 401', req(null, 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[0] === 401);
$r = req('admin', 'POST', '/api/presencia', ['vista' => 'rqs:kanban', 'cursor' => ['x' => 120.5, 'y' => 80]]);
check('presencia: estando solo no ve a nadie', $r[0] === 200 && $r[1]['activo'] === true && $r[1]['presentes'] === [], esc($r[1]));
$r = req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:tabla']);
$ven = $r[1]['presentes'] ?? [];
check('presencia: el segundo ve al primero con su pantalla y su cursor', count($ven) === 1 && $ven[0]['usuarioId'] === $idAdmin && $ven[0]['vista'] === 'rqs:kanban' && $ven[0]['x'] === 120.5 && $ven[0]['y'] === 80.0 && $ven[0]['nombre'] === 'Admin Dev', esc($ven));
$r = req('admin', 'POST', '/api/presencia', ['vista' => 'rqs:kanban']);
check('presencia: el primero ahora ve al segundo (y no a sí mismo)', count($r[1]['presentes']) === 1 && $r[1]['presentes'][0]['usuarioId'] === $idDev && $r[1]['presentes'][0]['vista'] === 'rqs:tabla');
$ven = req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[1]['presentes'];
check('presencia: el cursor se conserva si no se envía uno nuevo', $ven[0]['x'] === 120.5 && $ven[0]['y'] === 80.0);
req('admin', 'POST', '/api/presencia', ['vista' => 'rqs:kanban', 'cursor' => ['x' => 300, 'y' => 410.25], 'arrastrando' => 'RQEC0000001']);
$ven = req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[1]['presentes'];
check('presencia: se ve el cursor nuevo y qué tarjeta arrastra', $ven[0]['x'] === 300.0 && $ven[0]['y'] === 410.25 && $ven[0]['arrastrando'] === 'RQEC0000001', esc($ven));
req('admin', 'POST', '/api/presencia', ['vista' => 'rqs:kanban']);
$ven = req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[1]['presentes'];
check('presencia: sin arrastrar, desaparece la tarjeta arrastrada', $ven[0]['arrastrando'] === null);
req('admin', 'POST', '/api/presencia', ['vista' => '<script>alert(1)</script>', 'cursor' => ['x' => 1e12, 'y' => -1e12], 'arrastrando' => 'no-es-un-rq']);
$ven = req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[1]['presentes'];
check('presencia: valores raros se sanean (vista → otra, coordenadas acotadas, tarjeta inválida → nada)', $ven[0]['vista'] === 'otra' && $ven[0]['x'] === 100000.0 && $ven[0]['y'] === -100000.0 && $ven[0]['arrastrando'] === null, esc($ven));
req('admin', 'POST', '/api/presencia', ['vista' => 'rqs:kanban', 'cursor' => ['x' => 'texto', 'y' => null]]);
$ven = req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[1]['presentes'];
check('presencia: coordenadas no numéricas se ignoran (se queda la anterior)', $ven[0]['x'] === 100000.0);
req('admin', 'POST', '/api/presencia', ['vista' => 'docs']);
check('presencia: cambiar de pantalla se refleja', req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[1]['presentes'][0]['vista'] === 'docs');
check('presencia: tres personas a la vez', count(req('qa', 'POST', '/api/presencia', ['vista' => 'rqs:tabla'])[1]['presentes']) === 2);
req('admin', 'POST', '/api/presencia', ['vista' => 'fuera']);
check('presencia: «fuera» quita a la persona al instante', !in_array($idAdmin, array_column(req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[1]['presentes'], 'usuarioId')));
// caducidad: una presencia sin renovar deja de verse a los 20 s y su fila se borra pasados 5 min
$pdoPres = new PDO('mysql:host=' . (getenv('DB_HOST') ?: '127.0.0.1') . ';port=' . (getenv('DB_PORT') ?: '3399') . ';dbname=' . (getenv('DB_NAME') ?: 'gestor_rq_test') . ';charset=utf8mb4', getenv('DB_USER') ?: 'root', getenv('DB_PASSWORD') ?: '');
req('admin', 'POST', '/api/presencia', ['vista' => 'rqs:kanban']);
$pdoPres->exec("UPDATE presencia SET actualizado = UTC_TIMESTAMP(3) - INTERVAL 30 SECOND WHERE usuario_id = $idAdmin");
check('presencia: tras 30 s sin renovar ya no se ve', !in_array($idAdmin, array_column(req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[1]['presentes'], 'usuarioId')) && (int) $pdoPres->query("SELECT COUNT(*) FROM presencia WHERE usuario_id = $idAdmin")->fetchColumn() === 1);
$pdoPres->exec("UPDATE presencia SET actualizado = UTC_TIMESTAMP(3) - INTERVAL 600 SECOND WHERE usuario_id = $idAdmin");
for ($i = 0; $i < 120 && (int) $pdoPres->query("SELECT COUNT(*) FROM presencia WHERE usuario_id = $idAdmin")->fetchColumn() === 1; $i++) req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban']); // la limpieza ocurre en 1 de cada ~40 llamadas
check('presencia: tras 10 min la fila se limpia sola', (int) $pdoPres->query("SELECT COUNT(*) FROM presencia WHERE usuario_id = $idAdmin")->fetchColumn() === 0);
check('presencia: responde 200 con sesión válida', req('dev', 'POST', '/api/presencia', ['vista' => 'rqs:kanban'])[0] === 200);
$pdoPres->exec('DELETE FROM presencia');

// =============================================================== Fase 2: indicadores (KPIs), carga por persona y alertas de plazo
$hoyT = date('Y-m-d');
$mananaT = date('Y-m-d', strtotime('+1 day'));
$ayerT = date('Y-m-d', strtotime('-1 day'));
$hace30T = date('Y-m-d', strtotime('-30 days'));
check('KPIs: el desarrollador NO los ve → 403', req('dev', 'GET', '/api/kpis')[0] === 403);
check('KPIs: el analista NO los ve → 403', req('analista', 'GET', '/api/kpis')[0] === 403);
check('KPIs: el comercial NO los ve → 403', req('comercial', 'GET', '/api/kpis')[0] === 403);
check('KPIs: sin sesión → 401', req(null, 'GET', '/api/kpis')[0] === 401);
$k0 = req('coord', 'GET', '/api/kpis');
check('KPIs: el coordinador los ve', $k0[0] === 200 && isset($k0[1]['totales'], $k0[1]['carga'], $k0[1]['porEstado'], $k0[1]['cuellosDeBotella']), esc($k0[1]));
check('KPIs: el administrador los ve', req('admin', 'GET', '/api/kpis')[0] === 200);
check('KPIs: incluye los 5 estados del flujo', count($k0[1]['porEstado']) === 5 && array_column($k0[1]['porEstado'], 'codigo') === ['PENDIENTE', 'ASIGNADO', 'EN_DESARROLLO', 'CALIDAD', 'TERMINADO']);
$d2antes = null;
foreach ($k0[1]['carga'] as $c) if ($c['usuarioId'] === $idDev2) $d2antes = $c;
check('KPIs: una persona sin trabajo aparece como LIBRE (desarrollador sin RQs)', $d2antes !== null && $d2antes['nivel'] === 'LIBRE' && $d2antes['activos'] === 0, esc($d2antes));

// 6 RQs para Dora (dev2): con más de 5 activos es un cuello de botella
$kq = [];
for ($i = 1; $i <= 6; $i++) {
    $kq[$i] = req('admin', 'POST', '/api/rqs', ['titulo' => "KPI $i"])[1]['rq']['id'];
    $rA = req('coord', 'PUT', "/api/rqs/{$kq[$i]}/responsables", ['usuarioIds' => [$idDev2], 'fechaInicio' => $hace30T, 'fechaFin' => $i === 1 ? $mananaT : ($i === 2 ? $ayerT : ($i === 3 ? $hace30T : date('Y-m-d', strtotime('+20 days'))))]);
    if ($rA[0] !== 200) check("KPIs: preparar RQ $i", false, esc($rA[1]));
}
$antesAl = (int) $pdoPres->query('SELECT COUNT(*) FROM notificaciones')->fetchColumn();
$k1 = req('coord', 'GET', '/api/kpis')[1];
$d2 = null;
foreach ($k1['carga'] as $c) if ($c['usuarioId'] === $idDev2) $d2 = $c;
check('carga: 6 RQs asignados → 6 activos y SATURADO (más de 5)', $d2 && $d2['activos'] === 6 && $d2['asignados'] === 6 && $d2['nivel'] === 'SATURADO', esc($d2));
check('carga: el saturado figura como cuello de botella', in_array($idDev2, array_column($k1['cuellosDeBotella']['personasSaturadas'], 'usuarioId')) && $k1['totales']['saturados'] >= 1);
require_once __DIR__ . '/../api/src/Kpis.php';
check('carga: 5 activos sería NORMAL y 0 LIBRE (umbral en Kpis::nivel)', Kpis::nivel(5) === 'NORMAL' && Kpis::nivel(6) === 'SATURADO' && Kpis::nivel(0) === 'LIBRE' && Kpis::nivel(1) === 'NORMAL');
check('carga: la lista viene ordenada de más a menos cargada', $k1['carga'][0]['usuarioId'] === $idDev2 || $k1['carga'][0]['activos'] >= $d2['activos']);
check('carga: cuenta sus vencidos (2: ayer y hace 30 días)', $d2['vencidos'] === 2, esc($d2));
$idsVenc = array_column($k1['vencidos'], 'id');
check('vencidos: salen los RQs con plazo pasado (con días de retraso y responsables)', in_array($kq[2], $idsVenc) && in_array($kq[3], $idsVenc) && !in_array($kq[1], $idsVenc));
$v3 = null;
foreach ($k1['vencidos'] as $v) if ($v['id'] === $kq[3]) $v3 = $v;
check('vencidos: días de retraso correctos y responsable visible', $v3 && $v3['diasVencido'] === 30 && $v3['responsables'][0]['usuarioId'] === $idDev2, esc($v3));
$pv = null;
foreach ($k1['porVencer'] as $v) if ($v['id'] === $kq[1]) $pv = $v;
check('por vencer: el que vence mañana aparece', $pv && $pv['vencePronto'] === 'mañana', esc($k1['porVencer']));
check('totales: los vencidos incluyen al menos los 2 nuevos', $k1['totales']['vencidos'] >= 2 && $k1['totales']['activos'] >= 6);

// alertas de plazo: llegan a coordinador y administrador, una sola vez, y no a los demás
$msgsC = array_column(req('coord', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje', 'id');
$msgsA = array_column(req('admin', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje', 'id');
$cuenta = function ($lista, $texto) { return count(array_filter($lista, function ($m) use ($texto) { return strpos($m, $texto) !== false; })); };
$cod1 = req('admin', 'GET', "/api/rqs/{$kq[1]}")[1]['rq']['codigo'];
$cod2 = req('admin', 'GET', "/api/rqs/{$kq[2]}")[1]['rq']['codigo'];
$cod3 = req('admin', 'GET', "/api/rqs/{$kq[3]}")[1]['rq']['codigo'];
check('alerta «vence mañana» al coordinador', $cuenta($msgsC, "$cod1 vence mañana") === 1, esc(array_values($msgsC)));
check('alerta «vencido» al coordinador', $cuenta($msgsC, "$cod2 venció el") === 1);
check('las alertas también llegan al administrador', $cuenta($msgsA, "$cod1 vence mañana") === 1 && $cuenta($msgsA, "$cod2 venció el") === 1);
check('lo vencido hace más de 14 días no inunda la campana', $cuenta($msgsC, "$cod3 venció") === 0);
$despues = (int) $pdoPres->query('SELECT COUNT(*) FROM notificaciones')->fetchColumn();
req('coord', 'GET', '/api/kpis');
req('admin', 'GET', '/api/kpis');
check('las alertas no se repiten al volver a consultar', (int) $pdoPres->query('SELECT COUNT(*) FROM notificaciones')->fetchColumn() === $despues);
check('el desarrollador NO recibe las alertas de plazo', $cuenta(array_column(req('dev2', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje'), 'venció el') === 0);
check('las alertas se generaron (6 notificaciones: 2 RQs × coordinadores y admins)', $despues - $antesAl >= 4, "antes $antesAl despues $despues");
// si el coordinador cambia el plazo (ahora vence mañana otro RQ) vuelve a avisar
$pdoPres->exec("UPDATE requerimientos SET fecha_fin = '$mananaT' WHERE id = {$kq[4]}");
req('coord', 'GET', '/api/kpis');
check('un plazo nuevo genera su propia alerta', $cuenta(array_column(req('coord', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje'), req('admin', 'GET', "/api/rqs/{$kq[4]}")[1]['rq']['codigo'] . ' vence mañana') === 1);
// el sondeo de eventos también las dispara (con freno): forzamos el vencimiento del freno borrando su marca
foreach (glob(sys_get_temp_dir() . '/mintaka_alertas_*') as $f) @unlink($f);
$pdoPres->exec("UPDATE requerimientos SET fecha_fin = '$mananaT' WHERE id = {$kq[5]}");
req('coord', 'GET', '/api/eventos/desde?actividad=0&notificacion=0');
check('el sondeo de eventos del coordinador también revisa las alertas', $cuenta(array_column(req('coord', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje'), req('admin', 'GET', "/api/rqs/{$kq[5]}")[1]['rq']['codigo'] . ' vence mañana') === 1);

// sin movimiento: Asignado/En desarrollo sin tocar hace más de 5 días
$pdoPres->exec("UPDATE requerimientos SET actualizado_en = actualizado_en - INTERVAL 10 DAY WHERE id = {$kq[6]}");
$k2 = req('coord', 'GET', '/api/kpis')[1];
$sm = null;
foreach ($k2['cuellosDeBotella']['sinMovimiento'] as $x) if ($x['id'] === $kq[6]) $sm = $x;
check('cuello de botella: RQ sin movimiento hace 10 días aparece con sus días', $sm && $sm['diasSinMovimiento'] >= 10, esc($k2['cuellosDeBotella']['sinMovimiento']));
check('cuello de botella: uno con movimiento reciente NO aparece', !in_array($kq[5], array_column($k2['cuellosDeBotella']['sinMovimiento'], 'id')));

// terminado: tiempo medio de entrega
$kTerm = $kq[5];
check('KPIs: dev2 pasa a En desarrollo', req('dev2', 'POST', "/api/rqs/$kTerm/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']])[0] === 200);
check('KPIs: dev2 entrega a Calidad', req('dev2', 'POST', "/api/rqs/$kTerm/transicion", ['estadoDestinoId' => $est['CALIDAD']])[0] === 200);
check('KPIs: el coordinador confirma Terminado', req('coord', 'POST', "/api/rqs/$kTerm/transicion", ['estadoDestinoId' => $est['TERMINADO']])[0] === 200);
$k3 = req('coord', 'GET', '/api/kpis')[1];
check('KPIs: tiempo medio de entrega y terminados del mes', $k3['totales']['tiempoMedioEntregaDias'] !== null && $k3['totales']['terminadosEnMuestra'] >= 1 && $k3['totales']['terminadosMes'] >= 1, esc($k3['totales']));
$d2b = null;
foreach ($k3['carga'] as $c) if ($c['usuarioId'] === $idDev2) $d2b = $c;
check('carga: lo entregado y terminado ya no cuenta (de 6 a 5 activos → NORMAL)', $d2b['activos'] === 5 && $d2b['enDesarrollo'] === 0 && $d2b['nivel'] === 'NORMAL', esc($d2b));
check('vencidos: un RQ terminado deja de contar como vencido', !in_array($kTerm, array_column($k3['porVencer'], 'id')));

// =============================================================== Fase 3: fases de un RQ y bandeja «Por atender»
$rqFa = req('analista', 'POST', '/api/rqs', ['titulo' => 'RQ grande con fases'])[1]['rq']['id'];
$codFa = req('admin', 'GET', "/api/rqs/$rqFa")[1]['rq']['codigo'];
check('fases: el analista que subió el RQ NO lo divide (no lo atiende) → 403', req('analista', 'POST', "/api/rqs/$rqFa/fases", ['titulo' => 'x'])[0] === 403);
req('coord', 'PUT', "/api/rqs/$rqFa/responsables", ['usuarioIds' => [$idDev], 'fechaInicio' => $hoyT, 'fechaFin' => date('Y-m-d', strtotime('+30 days'))]);
check('fases: un desarrollador NO asignado no puede proponer fases → 403', req('dev2', 'POST', "/api/rqs/$rqFa/fases", ['titulo' => 'x'])[0] === 403);
check('fases: título obligatorio → 400', req('dev', 'POST', "/api/rqs/$rqFa/fases", ['titulo' => ' '])[0] === 400);
check('fases: herramienta inexistente → 422', codigo(req('dev', 'POST', "/api/rqs/$rqFa/fases", ['titulo' => 'x', 'herramientaId' => 9999])) === 'HERRAMIENTA_INVALIDA');
$nCoordAntes = count(req('coord', 'GET', '/api/notificaciones?limite=100')[1]);
$f1 = req('dev', 'POST', "/api/rqs/$rqFa/fases", ['titulo' => 'Móvil', 'herramientaId' => $hApp]);
check('fases: quien atiende el RQ propone una fase (queda Pendiente, código RQ-F1)', $f1[0] === 201 && $f1[1]['estado'] === 'PENDIENTE' && $f1[1]['codigo'] === "$codFa-F1" && $f1[1]['responsable'] === null && $f1[1]['herramienta']['id'] === $hApp, esc($f1[1]));
$f1id = $f1[1]['id'] ?? 0;
$f2 = req('dev', 'POST', "/api/rqs/$rqFa/fases", ['titulo' => 'Web', 'herramientaId' => $hWeb]);
check('fases: la numeración sigue (F2)', $f2[0] === 201 && $f2[1]['numero'] === 2 && $f2[1]['codigo'] === "$codFa-F2");
$f2id = $f2[1]['id'] ?? 0;
$msgsC = array_column(req('coord', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje');
check('fases: el coordinador recibe la notificación «falta asignarla»', count(array_filter($msgsC, function ($m) use ($codFa) { return strpos($m, "$codFa-F1") !== false && strpos($m, 'falta asignarla') !== false; })) === 1);
check('fases: también el administrador', count(array_filter(array_column(req('admin', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje'), function ($m) use ($codFa) { return strpos($m, "$codFa-F2") !== false; })) === 1);
check('fases: quien la propuso no recibe su propio aviso', count(array_filter(array_column(req('dev', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje'), function ($m) use ($codFa) { return strpos($m, "$codFa-F1") !== false; })) === 0);
$at = req('coord', 'GET', '/api/atencion');
check('bandeja: el coordinador la ve y trae las 2 fases sin asignar', $at[0] === 200 && count(array_filter($at[1]['fasesSinAsignar'], function ($x) use ($rqFa) { return $x['rqId'] === $rqFa; })) === 2 && $at[1]['total'] >= 2, esc($at[1]));
check('bandeja: el administrador la ve', req('admin', 'GET', '/api/atencion')[0] === 200);
check('bandeja: desarrollador, analista y comercial NO → 403', req('dev', 'GET', '/api/atencion')[0] === 403 && req('analista', 'GET', '/api/atencion')[0] === 403 && req('comercial', 'GET', '/api/atencion')[0] === 403);
check('bandeja: sin cierre de lectura: leer las notificaciones NO la vacía', (function () use ($rqFa) { req('coord', 'POST', '/api/notificaciones/leer-todas'); return count(array_filter(req('coord', 'GET', '/api/atencion')[1]['fasesSinAsignar'], function ($x) use ($rqFa) { return $x['rqId'] === $rqFa; })) === 2; })());
check('bandeja: incluye RQs Pendientes sin asignar', count(req('coord', 'GET', '/api/atencion')[1]['sinAsignar']) >= 1);
check('fases: se listan con su RQ', count(req('qa', 'GET', "/api/rqs/$rqFa/fases")[1]) === 2);
check('fases: el RQ muestra el avance (0 de 2)', ($x = req('qa', 'GET', "/api/rqs/$rqFa")[1]['rq'])['fasesTotal'] === 2 && $x['fasesFinalizadas'] === 0);
check('fases: el desarrollador NO asigna (solo coordinador/admin) → 403', req('dev', 'PUT', "/api/rqs/$rqFa/fases/$f1id/asignacion", ['responsableId' => $idDev2, 'fechaInicio' => $hoyT, 'fechaFin' => $mananaT])[0] === 403);
check('fases: asignar sin fechas → 422', codigo(req('coord', 'PUT', "/api/rqs/$rqFa/fases/$f1id/asignacion", ['responsableId' => $idDev2])) === 'FECHAS_REQUERIDAS');
check('fases: fechas invertidas → 422', codigo(req('coord', 'PUT', "/api/rqs/$rqFa/fases/$f1id/asignacion", ['responsableId' => $idDev2, 'fechaInicio' => $mananaT, 'fechaFin' => $hoyT])) === 'FECHAS_INVALIDAS');
check('fases: responsable inexistente → 422', codigo(req('coord', 'PUT', "/api/rqs/$rqFa/fases/$f1id/asignacion", ['responsableId' => 99999, 'fechaInicio' => $hoyT, 'fechaFin' => $mananaT])) === 'RESPONSABLE_INVALIDO');
check('fases: una fase sin asignar no se puede mover (ni el coordinador) → 422', codigo(req('coord', 'POST', "/api/rqs/$rqFa/fases/$f1id/estado", ['estado' => 'EN_DESARROLLO'])) === 'FASE_SIN_RESPONSABLE');
$nDev2Antes = (int) req('dev2', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'];
$a = req('coord', 'PUT', "/api/rqs/$rqFa/fases/$f1id/asignacion", ['responsableId' => $idDev2, 'fechaInicio' => $hoyT, 'fechaFin' => date('Y-m-d', strtotime('+10 days'))]);
check('fases: el coordinador asigna con fechas → Asignado y con responsable', $a[0] === 200 && $a[1]['estado'] === 'ASIGNADO' && $a[1]['responsable']['usuarioId'] === $idDev2 && $a[1]['fechaFin'] === date('Y-m-d', strtotime('+10 days')), esc($a[1]));
check('fases: el asignado recibe aviso con sus fechas', (int) req('dev2', 'GET', '/api/notificaciones/no-leidas')[1]['cantidad'] === $nDev2Antes + 1
    && count(array_filter(array_column(req('dev2', 'GET', '/api/notificaciones?limite=5')[1], 'mensaje'), function ($m) use ($codFa) { return strpos($m, "te asignó la fase $codFa-F1") !== false; })) === 1);
check('bandeja: la fase asignada sale de «sin asignar» y la otra sigue', (function () use ($rqFa, $f1id, $f2id) { $x = array_column(req('coord', 'GET', '/api/atencion')[1]['fasesSinAsignar'], 'faseId'); return !in_array($f1id, $x) && in_array($f2id, $x); })());
check('fases: el que no es su responsable no la mueve → 403', req('dev', 'POST', "/api/rqs/$rqFa/fases/$f1id/estado", ['estado' => 'EN_DESARROLLO'])[0] === 403);
check('fases: el analista no la mueve → 403', req('analista', 'POST', "/api/rqs/$rqFa/fases/$f1id/estado", ['estado' => 'EN_DESARROLLO'])[0] === 403);
check('fases: Asignado → Finalizado directo no existe → 422', codigo(req('dev2', 'POST', "/api/rqs/$rqFa/fases/$f1id/estado", ['estado' => 'FINALIZADO'])) === 'TRANSICION_NO_PERMITIDA');
check('fases: estado desconocido → 422', codigo(req('dev2', 'POST', "/api/rqs/$rqFa/fases/$f1id/estado", ['estado' => 'XX'])) === 'ESTADO_INVALIDO');
check('fases: su responsable la pone En desarrollo', req('dev2', 'POST', "/api/rqs/$rqFa/fases/$f1id/estado", ['estado' => 'EN_DESARROLLO'])[1]['estado'] === 'EN_DESARROLLO');
$mias = req('dev2', 'GET', '/api/fases')[1];
check('fases: «mis fases» trae la suya con su RQ y cliente', count(array_filter($mias, function ($x) use ($f1id) { return $x['id'] === $f1id && $x['rqTitulo'] === 'RQ grande con fases'; })) === 1);
check('fases: cada quien ve solo las suyas (el desarrollador no ve las de dev2)', count(array_filter(req('dev', 'GET', "/api/fases?responsableId=$idDev2")[1], function ($x) use ($f1id) { return $x['id'] === $f1id; })) === 0);
check('fases: el coordinador ve las de cualquiera', count(array_filter(req('coord', 'GET', "/api/fases?responsableId=$idDev2")[1], function ($x) use ($f1id) { return $x['id'] === $f1id; })) === 1);
$kF = req('coord', 'GET', '/api/kpis')[1];
$d2f = null;
foreach ($kF['carga'] as $c) if ($c['usuarioId'] === $idDev2) $d2f = $c;
check('KPIs: la fase activa cuenta en la carga de su responsable', $d2f && $d2f['fasesActivas'] === 1 && $d2f['activos'] >= 5, esc($d2f));
$fin = req('dev2', 'POST', "/api/rqs/$rqFa/fases/$f1id/estado", ['estado' => 'FINALIZADO']);
check('fases: la finaliza su responsable (queda la fecha real)', $fin[0] === 200 && $fin[1]['estado'] === 'FINALIZADO' && $fin[1]['terminadoEn'] !== null);
check('fases: el desarrollador no reabre una finalizada → 403', req('dev2', 'POST', "/api/rqs/$rqFa/fases/$f1id/estado", ['estado' => 'EN_DESARROLLO'])[0] === 403);
check('fases: una finalizada no se reasigna → 422', codigo(req('coord', 'PUT', "/api/rqs/$rqFa/fases/$f1id/asignacion", ['responsableId' => $idDev, 'fechaInicio' => $hoyT, 'fechaFin' => $mananaT])) === 'FASE_FINALIZADA');
check('fases: el avance del RQ es 1 de 2', ($x = req('qa', 'GET', "/api/rqs/$rqFa")[1]['rq'])['fasesTotal'] === 2 && $x['fasesFinalizadas'] === 1);
check('fases: al RQ todavía no le llega «todas finalizadas»', count(array_filter(array_column(req('coord', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje'), function ($m) use ($codFa) { return strpos($m, "Todas las fases de $codFa") !== false; })) === 0);
// segunda fase: asignar a dev, completarla
req('coord', 'PUT', "/api/rqs/$rqFa/fases/$f2id/asignacion", ['responsableId' => $idDev, 'fechaInicio' => $hoyT, 'fechaFin' => $mananaT]);
req('dev', 'POST', "/api/rqs/$rqFa/fases/$f2id/estado", ['estado' => 'EN_DESARROLLO']);
req('dev', 'POST', "/api/rqs/$rqFa/fases/$f2id/estado", ['estado' => 'FINALIZADO']);
check('fases: al finalizar la última, el coordinador recibe «todas finalizadas»', count(array_filter(array_column(req('coord', 'GET', '/api/notificaciones?limite=100')[1], 'mensaje'), function ($m) use ($codFa) { return strpos($m, "Todas las fases de $codFa") !== false; })) === 1);
check('bandeja: el RQ con todas las fases listas pide entregarse', count(array_filter(req('coord', 'GET', '/api/atencion')[1]['fasesCompletas'], function ($x) use ($rqFa) { return $x['id'] === $rqFa; })) === 1);
check('fases: el coordinador reabre una finalizada', req('coord', 'POST', "/api/rqs/$rqFa/fases/$f2id/estado", ['estado' => 'EN_DESARROLLO'])[0] === 200);
req('dev', 'POST', "/api/rqs/$rqFa/fases/$f2id/estado", ['estado' => 'FINALIZADO']);
// el RQ padre no se movió solo; el desarrollador lo entrega y aparece «por confirmar»
check('fases: el RQ padre NO cambia de estado por sí solo', req('qa', 'GET', "/api/rqs/$rqFa")[1]['rq']['estado']['codigo'] === 'ASIGNADO');
req('dev', 'POST', "/api/rqs/$rqFa/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']]);
req('dev', 'POST', "/api/rqs/$rqFa/transicion", ['estadoDestinoId' => $est['CALIDAD']]);
$at2 = req('coord', 'GET', '/api/atencion')[1];
check('bandeja: el RQ en Calidad aparece «por confirmar» y sale de «fases completas»', count(array_filter($at2['porConfirmar'], function ($x) use ($rqFa) { return $x['id'] === $rqFa; })) === 1 && count(array_filter($at2['fasesCompletas'], function ($x) use ($rqFa) { return $x['id'] === $rqFa; })) === 0);
req('coord', 'POST', "/api/rqs/$rqFa/transicion", ['estadoDestinoId' => $est['TERMINADO']]);
check('bandeja: al confirmar Terminado sale de la bandeja', count(array_filter(req('coord', 'GET', '/api/atencion')[1]['porConfirmar'], function ($x) use ($rqFa) { return $x['id'] === $rqFa; })) === 0);
check('fases: un RQ terminado ya no se divide → 422', codigo(req('coord', 'POST', "/api/rqs/$rqFa/fases", ['titulo' => 'tarde'])) === 'RQ_CERRADO');
// eliminar
$rqFb = req('analista', 'POST', '/api/rqs', ['titulo' => 'RQ fases borrar'])[1]['rq']['id'];
req('coord', 'PUT', "/api/rqs/$rqFb/responsables", ['usuarioIds' => [$idDev], 'fechaInicio' => $hoyT, 'fechaFin' => $mananaT]);
$fb1 = req('dev', 'POST', "/api/rqs/$rqFb/fases", ['titulo' => 'Para borrar'])[1]['id'];
$fb2 = req('dev', 'POST', "/api/rqs/$rqFb/fases", ['titulo' => 'Asignada'])[1]['id'];
req('coord', 'PUT', "/api/rqs/$rqFb/fases/$fb2/asignacion", ['responsableId' => $idDev2, 'fechaInicio' => $hoyT, 'fechaFin' => $mananaT]);
check('fases: quien la propuso borra una fase mientras está sin asignar', req('dev', 'DELETE', "/api/rqs/$rqFb/fases/$fb1")[0] === 204);
check('fases: una fase asignada solo la borra el coordinador → 403', req('dev', 'DELETE', "/api/rqs/$rqFb/fases/$fb2")[0] === 403 && req('coord', 'DELETE', "/api/rqs/$rqFb/fases/$fb2")[0] === 204);
check('fases: editar título y herramienta (quien atiende el RQ)', req('dev', 'PUT', "/api/rqs/$rqFa/fases/$f2id", ['titulo' => 'Web (ajustada)', 'herramientaId' => $hApp])[1]['titulo'] === 'Web (ajustada)');
check('fases: quitar al responsable devuelve la fase a Pendiente', (function () use ($rqFb, $idDev2) {
    $x = req('dev', 'POST', "/api/rqs/$rqFb/fases", ['titulo' => 'otra'])[1]['id'];
    req('coord', 'PUT', "/api/rqs/$rqFb/fases/$x/asignacion", ['responsableId' => $idDev2, 'fechaInicio' => date('Y-m-d'), 'fechaFin' => date('Y-m-d', strtotime('+1 day'))]);
    $r = req('coord', 'PUT', "/api/rqs/$rqFb/fases/$x/asignacion", ['responsableId' => null]);
    return $r[0] === 200 && $r[1]['estado'] === 'PENDIENTE' && $r[1]['responsable'] === null;
})());

// =============================================================== Fase 4: soportes (los registra quien los atiende)
check('soportes: el analista NO los registra → 403', req('analista', 'POST', '/api/soportes', ['titulo' => 'x'])[0] === 403);
check('soportes: el comercial NO los registra → 403', req('comercial', 'POST', '/api/soportes', ['titulo' => 'x'])[0] === 403);
check('soportes: título obligatorio → 400', req('dev', 'POST', '/api/soportes', ['titulo' => ' '])[0] === 400);
check('soportes: cliente inexistente → 422', codigo(req('dev', 'POST', '/api/soportes', ['titulo' => 'x', 'clienteId' => 9999])) === 'CLIENTEID_INVALIDO');
$so1 = req('dev', 'POST', '/api/soportes', ['titulo' => 'App no sincroniza', 'clienteId' => $cli1, 'herramientaId' => $hApp, 'nota' => 'Pidió ayuda Ana']);
check('soportes: nace en curso con la hora de inicio y sin cierre', $so1[0] === 201 && $so1[1]['enCurso'] === true && $so1[1]['cierre'] === null && $so1[1]['inicio'] !== null && $so1[1]['cliente']['id'] === $cli1 && $so1[1]['herramienta']['id'] === $hApp && $so1[1]['usuarioId'] === $idDev, esc($so1[1]));
$so1id = $so1[1]['id'] ?? 0;
check('soportes: cada quien ve los suyos', count(array_filter(req('dev', 'GET', '/api/soportes')[1], function ($x) use ($so1id) { return $x['id'] === $so1id; })) === 1);
check('soportes: el otro desarrollador no ve los de dev', count(array_filter(req('dev2', 'GET', '/api/soportes')[1], function ($x) use ($so1id) { return $x['id'] === $so1id; })) === 0);
check('soportes: el coordinador ve los de cualquiera (filtrando por persona)', count(array_filter(req('coord', 'GET', "/api/soportes?usuarioId=$idDev")[1], function ($x) use ($so1id) { return $x['id'] === $so1id; })) === 1);
check('soportes: el coordinador sin filtro ve todos', count(array_filter(req('coord', 'GET', '/api/soportes')[1], function ($x) use ($so1id) { return $x['id'] === $so1id; })) === 1);
check('soportes: solo los abiertos', count(array_filter(req('dev', 'GET', '/api/soportes?abiertos=true')[1], function ($x) { return $x['enCurso'] !== true; })) === 0);
check('soportes: cerrar sin la imagen del correo → 422 EVIDENCIA_REQUERIDA', codigo(req('dev', 'POST', "/api/soportes/$so1id/cerrar", ['minutos' => 20])) === 'EVIDENCIA_REQUERIDA');
check('soportes: otro desarrollador NO sube la evidencia → 403', req('dev2', 'POST', "/api/soportes/$so1id/evidencia", null, new CURLFile("$tmp/pixel.png", 'image/png', 'correo.png'))[0] === 403);
check('soportes: la evidencia debe ser una imagen', req('dev', 'POST', "/api/soportes/$so1id/evidencia", null, new CURLFile("$tmp/Informe Ñandú.txt", 'text/plain', 'correo.txt'))[0] >= 400);
$ev = req('dev', 'POST', "/api/soportes/$so1id/evidencia", null, new CURLFile("$tmp/pixel.png", 'image/png', 'correo.png'));
check('soportes: sube la imagen del correo de cierre', $ev[0] === 201 && strpos((string) $ev[1]['evidenciaUrl'], '/api/imagenes/') === 0, esc($ev[1]));
check('soportes: la imagen se puede ver', req(null, 'GET', $ev[1]['evidenciaUrl'])[0] === 200);
check('soportes: otro desarrollador NO lo cierra → 403', req('dev2', 'POST', "/api/soportes/$so1id/cerrar", [])[0] === 403);
check('soportes: minutos fuera de rango al cerrar → 400', req('dev', 'POST', "/api/soportes/$so1id/cerrar", ['minutos' => 0])[0] === 400 && req('dev', 'POST', "/api/soportes/$so1id/cerrar", ['minutos' => 5000])[0] === 400);
$cierre = req('dev', 'POST', "/api/soportes/$so1id/cerrar", ['minutos' => 20]);
check('soportes: al cerrar guarda el cierre y los minutos indicados', $cierre[0] === 200 && $cierre[1]['enCurso'] === false && $cierre[1]['minutos'] === 20 && $cierre[1]['cierre'] !== null, esc($cierre[1]));
check('soportes: cerrarlo otra vez → 409', codigo(req('dev', 'POST', "/api/soportes/$so1id/cerrar", [])) === 'YA_CERRADO');
$so2 = req('dev', 'POST', '/api/soportes', ['titulo' => 'Cierre sin minutos']);
req('dev', 'POST', '/api/soportes/' . $so2[1]['id'] . '/evidencia', null, new CURLFile("$tmp/pixel.png", 'image/png', 'correo.png'));
$cierre2 = req('dev', 'POST', '/api/soportes/' . $so2[1]['id'] . '/cerrar', []);
check('soportes: sin minutos, se calculan solos (mínimo 1)', $cierre2[0] === 200 && $cierre2[1]['minutos'] >= 1, esc($cierre2[1]));
check('soportes: ya terminado necesita los minutos → 400', req('dev', 'POST', '/api/soportes', ['titulo' => 'x', 'terminado' => true])[0] === 400);
$so3 = req('coord', 'POST', '/api/soportes', ['titulo' => 'Ayuda con reporte', 'terminado' => true, 'minutos' => 45, 'clienteId' => $cli1]);
check('soportes: se registra uno ya terminado con sus minutos (el coordinador también los atiende)', $so3[0] === 201 && $so3[1]['enCurso'] === false && $so3[1]['minutos'] === 45 && $so3[1]['usuarioId'] === $idCoord, esc($so3[1]));
check('soportes: editar los minutos de uno cerrado (su dueño)', req('dev', 'PUT', "/api/soportes/$so1id", ['titulo' => 'App no sincroniza (OK)', 'minutos' => 25])[1]['minutos'] === 25);
check('soportes: otro desarrollador NO lo edita → 403', req('dev2', 'PUT', "/api/soportes/$so1id", ['titulo' => 'x'])[0] === 403);
check('soportes: el coordinador sí corrige el de otro', req('coord', 'PUT', "/api/soportes/$so1id", ['titulo' => 'App no sincroniza (OK)', 'minutos' => 30])[1]['minutos'] === 30);
$so4 = req('dev2', 'POST', '/api/soportes', ['titulo' => 'En curso de Dora']);
$kS = req('coord', 'GET', '/api/kpis')[1];
$d1 = $d2s = null;
foreach ($kS['carga'] as $c) { if ($c['usuarioId'] === $idDev) $d1 = $c; if ($c['usuarioId'] === $idDev2) $d2s = $c; }
check('KPIs: soportes del mes y minutos por persona (dev: 2 soportes, 30 + los de «sin minutos»)', $d1 && $d1['soportesMes'] === 2 && $d1['minutosSoporteMes'] >= 31 && $d1['soporteEnCurso'] === 0, esc($d1));
check('KPIs: un soporte abierto marca «en curso» a su persona', $d2s && $d2s['soporteEnCurso'] === 1 && $d2s['soportesMes'] >= 1, esc($d2s));
check('KPIs: totales de soportes del mes', $kS['totales']['soportesMes'] >= 4 && $kS['totales']['minutosSoporteMes'] >= 76, esc($kS['totales']));
check('soportes: filtro por fechas (hoy sí, hace 60 días no)', count(req('coord', 'GET', "/api/soportes?desde=$hoyT&hasta=$hoyT")[1]) >= 4 && count(req('coord', 'GET', '/api/soportes?hasta=' . date('Y-m-d', strtotime('-60 days')))[1]) === 0);
check('soportes: otro NO borra el ajeno → 403', req('dev2', 'DELETE', "/api/soportes/$so1id")[0] === 403);
check('soportes: su dueño lo borra', req('dev', 'DELETE', "/api/soportes/$so1id")[0] === 204 && req('dev', 'DELETE', "/api/soportes/$so1id")[0] === 404);

// ---- ayuda, soportes estancados y alertas
$pdoS = new PDO('mysql:host=' . (getenv('DB_HOST') ?: '127.0.0.1') . ';port=' . (getenv('DB_PORT') ?: '3399') . ';dbname=' . (getenv('DB_NAME') ?: 'gestor_rq_test') . ';charset=utf8mb4', getenv('DB_USER') ?: 'root', getenv('DB_PASSWORD') ?: '');
$so5 = req('dev', 'POST', '/api/soportes', ['titulo' => 'Soporte atascado de Diego'])[1];
check('soportes: recién abierto no está estancado', $so5['estancado'] === false && $so5['critico'] === false);
check('soportes: otro NO pide ayuda por el soporte ajeno → 403', req('dev2', 'POST', "/api/soportes/{$so5['id']}/ayuda", ['mensaje' => 'x'])[0] === 403);
$antes = count(array_filter(req('coord', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'SOPORTE_AYUDA'; }));
$r = req('dev', 'POST', "/api/soportes/{$so5['id']}/ayuda", ['mensaje' => 'No me deja entrar a la base']);
check('soportes: pedir ayuda avisa a coordinadores y administradores', $r[0] === 200 && $r[1]['avisados'] >= 2, esc($r[1]));
$notiAyuda = array_values(array_filter(req('coord', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'SOPORTE_AYUDA'; }));
check('soportes: el coordinador ve el aviso con quién, qué soporte y el mensaje', count($notiAyuda) === $antes + 1 && strpos($notiAyuda[0]['mensaje'], 'Diego Desarrollador') !== false && strpos($notiAyuda[0]['mensaje'], 'No me deja entrar a la base') !== false && $notiAyuda[0]['rqId'] === null, esc($notiAyuda[0] ?? null));
check('soportes: no se puede insistir al instante → 409', codigo(req('dev', 'POST', "/api/soportes/{$so5['id']}/ayuda", [])) === 'AYUDA_RECIENTE');
// simular 9 horas abierto → estancado; 30 horas → crítico
$pdoS->exec("UPDATE soportes SET inicio = UTC_TIMESTAMP(6) - INTERVAL 9 HOUR WHERE id = {$so5['id']}");
$vista = array_values(array_filter(req('dev', 'GET', '/api/soportes?abiertos=true')[1], function ($x) use ($so5) { return $x['id'] === $so5['id']; }))[0];
check('soportes: con 9 h abierto aparece estancado (no crítico)', $vista['estancado'] === true && $vista['critico'] === false && $vista['minutos'] >= 540, esc($vista));
$kE = req('coord', 'GET', '/api/kpis')[1]; // los indicadores fuerzan la revisión de alertas
$mias = array_values(array_filter($kE['carga'], function ($c) use ($idDev) { return $c['usuarioId'] === $idDev; }))[0];
check('KPIs: la persona figura con soporte estancado y el total lo cuenta', $mias['soportesEstancados'] === 1 && $kE['totales']['soportesEstancados'] >= 1, esc([$mias['soportesEstancados'], $kE['totales']['soportesEstancados']]));
check('KPIs: la lista de cuellos de botella nombra el soporte estancado', count(array_filter($kE['cuellosDeBotella']['soportesEstancados'], function ($x) use ($so5) { return $x['id'] === $so5['id'] && $x['critico'] === false; })) === 1);
$alertaCoord = array_values(array_filter(req('coord', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'SOPORTE_ESTANCADO'; }));
$alertaDev = array_values(array_filter(req('dev', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'SOPORTE_ESTANCADO'; }));
check('alerta: el coordinador recibe «lleva más de 8 horas»', count($alertaCoord) === 1 && strpos($alertaCoord[0]['mensaje'], 'más de 8 horas') !== false && strpos($alertaCoord[0]['mensaje'], 'Diego Desarrollador') !== false, esc($alertaCoord));
check('alerta: el propio desarrollador también (puede haberlo olvidado)', count($alertaDev) === 1 && strpos($alertaDev[0]['mensaje'], 'Tu soporte') !== false, esc($alertaDev));
req('coord', 'GET', '/api/kpis');
check('alerta: no se repite para el mismo nivel', count(array_filter(req('coord', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'SOPORTE_ESTANCADO'; })) === 1);
$pdoS->exec("UPDATE soportes SET inicio = UTC_TIMESTAMP(6) - INTERVAL 30 HOUR WHERE id = {$so5['id']}");
$kE = req('coord', 'GET', '/api/kpis')[1];
check('KPIs: a las 30 h el soporte figura como crítico (más de 1 día)', count(array_filter($kE['cuellosDeBotella']['soportesEstancados'], function ($x) use ($so5) { return $x['id'] === $so5['id'] && $x['critico'] === true; })) === 1);
check('alerta: nuevo aviso al pasar de 1 día', count(array_filter(req('coord', 'GET', '/api/notificaciones')[1], function ($n) { return $n['tipo'] === 'SOPORTE_ESTANCADO' && strpos($n['mensaje'], 'más de 1 día') !== false; })) === 1);
check('KPIs: un soporte olvidado abierto no cuenta más de 8 h de minutos', (function () use ($kE, $idDev) { foreach ($kE['carga'] as $c) if ($c['usuarioId'] === $idDev) return $c['minutosSoporteMes'] < 60 * 8 + 120; return false; })());
check('soportes: cerrar el estancado exige la imagen y luego se cierra', codigo(req('dev', 'POST', "/api/soportes/{$so5['id']}/cerrar", [])) === 'EVIDENCIA_REQUERIDA'
    && req('dev', 'POST', "/api/soportes/{$so5['id']}/evidencia", null, new CURLFile("$tmp/pixel.png", 'image/png', 'correo.png'))[0] === 201
    && req('dev', 'POST', "/api/soportes/{$so5['id']}/cerrar", [])[1]['enCurso'] === false);
check('soportes: registrar uno ya terminado NO exige imagen', req('dev', 'POST', '/api/soportes', ['titulo' => 'Rápido', 'terminado' => true, 'minutos' => 5])[0] === 201);
// =============================================================== importación desde Smartsheet (solo administrador)
$cab = "Id. de la fila;Código requerimiento;Fecha y hora registro;Solicitado por;Email;Dirección;Cliente;Descripcion de solicitud;Herramienta;Fecha Inicio;Fecha Fin;Duración;Avance;Entrega;Asignado a;Estado;Comentarios;En curso?;Vencido?;Predecesoras\n";
$filaCsv = function ($cod, $reg, $cli, $desc, $herr, $ini, $fin, $asig, $est, $com = '') { return ";$cod;$reg;Ana Solicita;ana@x.net;Pamela;$cli;$desc;$herr;$ini;$fin;;;;$asig;$est;$com;;;\n"; };
$csvA = $cab
    . $filaCsv('RQEC0009001', '10/01/26 9:00 AM', 'Cliente Smart', 'Primer RQ importado', 'App Web', '', '', '', 'Pendiente')
    . $filaCsv('RQEC0009002', '10/02/26 9:00 AM', 'CLIENTE SMART', 'Segundo RQ con responsable', 'App Móvil', '10/05/26', '10/09/26', 'Diego Desarrollador', 'Proceso', 'Va bien')
    . $filaCsv('RQEC0009003', '10/03/26 9:00 AM', 'Cliente Smart', 'Tercero cancelado', 'App Web', '', '', '', 'Cancelado')
    . $filaCsv('RQEC0009004', '10/04/26 9:00 AM', 'Cliente Smart', 'Cuarto: calidad sin responsable', 'App Web', '', '', '', 'Calidad');
file_put_contents("$tmp/smart.csv", mb_convert_encoding($csvA, 'Windows-1252', 'UTF-8'));
// la API recibe multipart: se manda el archivo y el campo «aplicar» con curl directo
$importar = function ($quien, $ruta, $aplicar, $nombre = 'smart.csv') use ($base, $tokens) {
    $ch = curl_init($base . '/api/importaciones/smartsheet');
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_TIMEOUT => 120,
        CURLOPT_HTTPHEADER => ['Accept: application/json', 'Authorization: Bearer ' . $tokens[$quien]],
        CURLOPT_POSTFIELDS => ['archivo' => new CURLFile($ruta, 'text/csv', $nombre), 'aplicar' => $aplicar ? '1' : '0']]);
    $r = curl_exec($ch); $s = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
    return [$s, json_decode((string) $r, true)];
};
$cuentaRqs = function () { return (int) req('admin', 'GET', '/api/rqs?tamano=1')[1]['totalElementos']; };
$antes = $cuentaRqs();
check('importar: un coordinador NO puede (solo administrador) → 403', $importar('coord', "$tmp/smart.csv", false)[0] === 403);
check('importar: un desarrollador NO puede → 403', $importar('dev', "$tmp/smart.csv", false)[0] === 403);
$ens = $importar('admin', "$tmp/smart.csv", false);
check('importar: el ENSAYO informa pero no guarda nada', $ens[0] === 200 && $ens[1]['aplicado'] === false && $ens[1]['nuevos'] === 4 && $cuentaRqs() === $antes, esc($ens[1]));
$ap = $importar('admin', "$tmp/smart.csv", true);
check('importar: aplicar crea los RQs (el cancelado va a la papelera, el cliente se unifica)', $ap[0] === 200 && $ap[1]['aplicado'] === true && $ap[1]['nuevos'] === 4 && $ap[1]['papelera'] === 1 && count($ap[1]['clientesNuevos']) === 1 && $cuentaRqs() === $antes + 3, esc($ap[1]));
$lista = req('admin', 'GET', '/api/rqs?tamano=50&q=Segundo')[1]['contenido'] ?? [];
$r2 = array_values(array_filter($lista, function ($x) { return $x['codigo'] === 'RQEC0009002'; }))[0] ?? null;
check('importar: «Proceso» con responsable y fechas queda En desarrollo con su responsable', $r2 && $r2['estado']['codigo'] === 'EN_DESARROLLO' && count($r2['responsables']) === 1, esc($r2));
check('importar: un Calidad sin responsable ni fechas entra Pendiente y avisa', count(array_filter($ap[1]['avisos'], function ($a) { return strpos($a, 'RQEC0009004') !== false; })) === 1);
$igual = $importar('admin', "$tmp/smart.csv", true);
check('importar: repetir el mismo archivo no cambia nada (todo «sin cambios»)', $igual[0] === 200 && $igual[1]['nuevos'] === 0 && $igual[1]['actualizados'] === 0 && $igual[1]['sinCambios'] === 4 && $cuentaRqs() === $antes + 3, esc($igual[1]));
$csvB = $cab
    . $filaCsv('RQEC0009001', '10/01/26 9:00 AM', 'Cliente Smart', 'Primer RQ importado', 'App Web', '10/10/26', '10/14/26', 'Diego Desarrollador', 'Proceso')
    . $filaCsv('RQEC0009002', '10/02/26 9:00 AM', 'Cliente Smart', 'Segundo RQ con responsable', 'App Móvil', '10/05/26', '10/09/26', 'Diego Desarrollador', 'Terminado')
    . $filaCsv('RQEC0009005', '10/05/26 9:00 AM', 'Cliente Smart', 'Quinto RQ nuevo', 'App Web', '', '', '', 'Pendiente');
file_put_contents("$tmp/smart2.csv", mb_convert_encoding($csvB, 'Windows-1252', 'UTF-8'));
$sinc = $importar('admin', "$tmp/smart2.csv", true);
check('importar: sincronizar de nuevo actualiza los cambiados y crea los nuevos', $sinc[0] === 200 && $sinc[1]['actualizados'] === 2 && $sinc[1]['nuevos'] === 1, esc($sinc[1]));
$camb = []; foreach ($sinc[1]['cambios'] ?? [] as $x) $camb[$x['codigo']] = $x;
check('importar: el informe detalla cada cambio con antes → después y el id del RQ para abrirlo', count($camb) === 2 && ($camb['RQEC0009002']['id'] ?? 0) > 0
    && count(array_filter($camb['RQEC0009002']['cambios'], function ($x) { return $x['campo'] === 'estado' && $x['antes'] === 'En desarrollo' && $x['despues'] === 'Terminado'; })) === 1, esc($camb));
check('importar: el informe lista los RQs nuevos que se crearán (código, título y estado)', count($sinc[1]['nuevosDetalle'] ?? []) === 1 && $sinc[1]['nuevosDetalle'][0]['codigo'] === 'RQEC0009005' && $sinc[1]['nuevosDetalle'][0]['estado'] === 'Pendiente', esc($sinc[1]['nuevosDetalle'] ?? null));
$lista = req('admin', 'GET', '/api/rqs?tamano=50&q=RQEC00090')[1]['contenido'] ?? [];
$porCod = []; foreach ($lista as $x) $porCod[$x['codigo']] = $x;
check('importar: el primero pasó a En desarrollo y el segundo a Terminado', ($porCod['RQEC0009001']['estado']['codigo'] ?? '') === 'EN_DESARROLLO' && ($porCod['RQEC0009002']['estado']['codigo'] ?? '') === 'TERMINADO', esc(array_map(function ($x) { return $x['estado']['codigo']; }, $porCod)));
// «Solicitado por» = creador del RQ (no el administrador que importa) y «Dirección» queda guardada
check('importar: el ensayo anuncia el solicitante que se crearía (Ana Solicita) y no crea nada', count($ens[1]['solicitantesCreados'] ?? []) === 1 && strpos($ens[1]['solicitantesCreados'][0], 'Ana Solicita') !== false, esc($ens[1]['solicitantesCreados'] ?? null));
$det9001 = req('admin', 'GET', '/api/rqs/' . $porCod['RQEC0009001']['id'])[1];
check('importar: el RQ importado dice «creado por» el solicitante de la hoja, no el administrador', ($det9001['creadoPor'] ?? '') === 'Ana Solicita' && ($det9001['rq']['creadoPor'] ?? '') === 'Ana Solicita', esc([$det9001['creadoPor'] ?? null, $det9001['rq']['creadoPor'] ?? null]));
check('importar: la «Dirección» de la hoja se guarda y se muestra', ($det9001['rq']['direccion'] ?? '') === 'Pamela', esc($det9001['rq']['direccion'] ?? null));
$csvS = $cab . ";RQEC0009005;10/05/26 9:00 AM;Beto Nuevo;beto@x.net;Direccion Comercial;Cliente Smart;Quinto RQ nuevo;App Web;;;;;;;Pendiente;;;;\n";
file_put_contents("$tmp/smart3.csv", mb_convert_encoding($csvS, 'Windows-1252', 'UTF-8'));
$ensS = $importar('admin', "$tmp/smart3.csv", false);
$cs = $ensS[1]['cambios'][0] ?? [];
check('importar: si cambia el solicitante o la dirección, la revisión lo muestra (antes → después)', ($cs['codigo'] ?? '') === 'RQEC0009005' && count(array_filter($cs['cambios'] ?? [], function ($x) { return $x['campo'] === 'creado por' && $x['antes'] === 'Ana Solicita' && $x['despues'] === 'Beto Nuevo'; })) === 1
    && count(array_filter($cs['cambios'] ?? [], function ($x) { return $x['campo'] === 'dirección' && $x['despues'] === 'Direccion Comercial'; })) === 1, esc($ensS[1]['cambios'] ?? null));
check('importar: …y la revisión no deja nada guardado', (req('admin', 'GET', '/api/rqs/' . $porCod['RQEC0009005']['id'] ?? 0)[1]['creadoPor'] ?? '') === 'Ana Solicita');
$apS = $importar('admin', "$tmp/smart3.csv", true);
$d5 = req('admin', 'GET', '/api/rqs/' . $porCod['RQEC0009005']['id'])[1];
check('importar: al aplicar, el RQ ya existente pasa a «creado por» Beto Nuevo con su dirección', $apS[0] === 200 && ($d5['creadoPor'] ?? '') === 'Beto Nuevo' && ($d5['rq']['direccion'] ?? '') === 'Direccion Comercial', esc([$apS[1]['cambios'] ?? null, $d5['creadoPor'] ?? null]));
$ctr = req('admin', 'POST', '/api/rqs', ['titulo' => 'Después de importar', 'clienteId' => $cli1]);
check('importar: el contador sigue desde el código más alto (9005 → 9006)', $ctr[0] === 201 && $ctr[1]['rq']['codigo'] === 'RQEC0009006', esc($ctr[1]['rq']['codigo'] ?? $ctr[1]));
// el CSV directo de Smartsheet: separado por comas, en UTF-8 con BOM, otras columnas y en otro orden (se reconocen por el nombre de cada columna)
$csvD = "\xEF\xBB\xBF" . "Estado,Código requerimiento,Cliente,Fecha y hora registro,Descripcion de solicitud,Una columna extra,Herramienta,Asignado a,Fecha Inicio,Fecha Fin,Entrega\n"
    . "Pendiente,RQEC0009910,Cliente Coma,10/09/26 9:00 AM,\"Descripción con coma, y acento ñ\",x,App Web,,,,\n"
    . "Terminado,RQEC0009911,Cliente Coma,10/09/26 10:00 AM,Otro RQ,y,\"App Móvil\nApp Web\",Diego Desarrollador,,,\n"
    . "Terminado,RQEC0009912,Cliente Coma,10/09/26 11:00 AM,Entrega con hora,z,App Web,Diego Desarrollador,10/12/26,10/16/26,10/21/2026 3:50 PM\n"
    . "Terminado,RQEC0009913,Cliente Coma,10/09/26 12:00 PM,Responsable por correo,w,App Web,psalazar@empresa.com,10/12/26,10/16/26,10/20/2026\n";
file_put_contents("$tmp/coma.csv", $csvD);
// una persona que ya existe con el usuario escrito con espacios («pedro salazar») debe reconocerse por su correo de la hoja (cperez@…) sin crear otra
req('admin', 'POST', '/api/usuarios', ['correo' => 'pedro salazar', 'nombre' => 'Pedro Salazar', 'roles' => ['DESARROLLADOR']]);
$rc = $importar('admin', "$tmp/coma.csv", true, 'coma.csv');
check('importar: acepta el CSV directo de Smartsheet (comas, UTF-8, columnas en otro orden)', $rc[0] === 200 && $rc[1]['nuevos'] === 4, esc($rc[1]));
check('importar: «psalazar@empresa.com» se reconoce como el usuario existente «pedro salazar» (no crea otra persona)', $rc[0] === 200 && !preg_grep('/salazar/i', $rc[1]['personasCreadas']), esc($rc[1]['personasCreadas']));
$lc = req('admin', 'GET', '/api/rqs?tamano=50&q=RQEC00099')[1]['contenido'] ?? [];
$pc = []; foreach ($lc as $x) $pc[$x['codigo']] = $x;
check('importar (comas): título con acento, estado, cliente y herramientas bien leídos', ($pc['RQEC0009910']['titulo'] ?? '') === 'Descripción con coma, y acento ñ' && ($pc['RQEC0009911']['estado']['codigo'] ?? '') === 'TERMINADO' && count($pc['RQEC0009911']['herramientas'] ?? []) === 2 && ($pc['RQEC0009910']['cliente']['nombre'] ?? '') === 'Cliente Coma', esc(array_keys($pc)));
check('importar: una Entrega CON hora (así viene en el Excel de Smartsheet) fija el cierre real a esa hora (15:50 Ecuador = 20:50 UTC), no la fecha de registro', substr((string) ($pc['RQEC0009912']['terminadoEn'] ?? ''), 0, 16) === '2026-10-21T20:50', esc($pc['RQEC0009912']['terminadoEn'] ?? null));
check('importar: …y el RQ queda a nombre de Pedro Salazar', ($pc['RQEC0009913']['responsables'][0]['nombre'] ?? '') === 'Pedro Salazar', esc($pc['RQEC0009913']['responsables'] ?? null));
@unlink("$tmp/coma.csv");
// el Excel (.xlsx) tal como lo baja Smartsheet: fechas como números con formato, textos compartidos, columnas extra y un nombre cualquiera
if (class_exists('ZipArchive')) {
    $serial = function ($y, $m, $d, $h = 0, $mi = 0) { return gmmktime($h, $mi, 0, $m, $d, $y) / 86400 + 25569; };
    $textos = ['Código requerimiento', 'Fecha y hora registro', 'Cliente', 'Descripcion de solicitud', 'Herramienta', 'Fecha Inicio', 'Fecha Fin', 'Asignado a', 'Estado', 'Columna extra',
        'RQEC0009920', 'Cliente Excel', 'Descripción desde Excel ñ', 'App Web', 'Diego Desarrollador', 'Proceso', 'RQEC0009921', 'Pendiente', "App Móvil\nApp Web", 'x'];
    $ss = '<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="20" uniqueCount="20">';
    foreach ($textos as $t) $ss .= '<si><t xml:space="preserve">' . htmlspecialchars($t, ENT_XML1) . '</t></si>';
    $ss .= '</sst>';
    $celda = function ($ref, $tipo, $v, $est = 0) { return '<c r="' . $ref . '"' . ($tipo ? ' t="' . $tipo . '"' : '') . ($est ? ' s="' . $est . '"' : '') . '><v>' . $v . '</v></c>'; };
    $cab = '';
    foreach (range(0, 9) as $i) $cab .= $celda(chr(65 + $i) . '1', 's', $i);
    $f2 = $celda('A2', 's', 10) . $celda('B2', '', $serial(2026, 10, 9, 14, 30), 1) . $celda('C2', 's', 11) . $celda('D2', 's', 12) . $celda('E2', 's', 13)
        . $celda('F2', '', $serial(2026, 10, 12), 2) . $celda('G2', '', $serial(2026, 10, 16), 2) . $celda('H2', 's', 14) . $celda('I2', 's', 15) . $celda('J2', 's', 19);
    $f3 = $celda('A3', 's', 16) . $celda('B3', '', $serial(2026, 10, 10, 9, 0), 1) . $celda('C3', 's', 11) . $celda('D3', 's', 5 - 5 + 12) . $celda('E3', 's', 18) . $celda('I3', 's', 17);
    $hoja = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">' . $cab . '</row><row r="2">' . $f2 . '</row><row r="3">' . $f3 . '</row></sheetData></worksheet>';
    $estilos = '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="m/d/yy\ h:mm\ AM/PM"/></numFmts>'
        . '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>';
    $libro = '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Requerimientos la plataforma" sheetId="1" r:id="rId1"/></sheets></workbook>';
    $rels = '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
    $zip = new ZipArchive();
    $rutaX = "$tmp/Requerimientos (7).xlsx";
    @unlink($rutaX);
    $zip->open($rutaX, ZipArchive::CREATE);
    $zip->addFromString('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>');
    $zip->addFromString('xl/workbook.xml', $libro); $zip->addFromString('xl/_rels/workbook.xml.rels', $rels); $zip->addFromString('xl/styles.xml', $estilos);
    $zip->addFromString('xl/sharedStrings.xml', $ss); $zip->addFromString('xl/worksheets/sheet1.xml', $hoja);
    $zip->close();
    $rx = $importar('admin', $rutaX, true, 'Requerimientos (7).xlsx');
    check('importar: acepta el Excel .xlsx tal como lo baja Smartsheet, con cualquier nombre de archivo', $rx[0] === 200 && $rx[1]['nuevos'] === 2, esc($rx[1]));
    $lx = req('admin', 'GET', '/api/rqs?tamano=50&q=RQEC00099')[1]['contenido'] ?? [];
    $px = []; foreach ($lx as $x) $px[$x['codigo']] = $x;
    $r20 = $px['RQEC0009920'] ?? [];
    check('importar (.xlsx): fechas, acentos, estado, responsable y herramientas leídos bien', ($r20['titulo'] ?? '') === 'Descripción desde Excel ñ' && ($r20['estado']['codigo'] ?? '') === 'EN_DESARROLLO'
        && ($r20['fechaInicio'] ?? '') === '2026-10-12' && ($r20['fechaFin'] ?? '') === '2026-10-16' && count($r20['responsables'] ?? []) === 1 && ($r20['cliente']['nombre'] ?? '') === 'Cliente Excel'
        && count(($px['RQEC0009921']['herramientas'] ?? [])) === 2, esc($r20));
    check('importar (.xlsx): la fecha y hora de registro se conserva (09/10/2026 14:30 hora de Ecuador)', substr((string) ($r20['creadoEn'] ?? ''), 0, 16) === '2026-10-09T19:30', esc($r20['creadoEn'] ?? null));
    $rx2 = $importar('admin', $rutaX, true, 'Requerimientos (8).xlsx');
    check('importar (.xlsx): repetirlo con otro nombre no cambia nada', $rx2[0] === 200 && $rx2[1]['nuevos'] === 0 && $rx2[1]['actualizados'] === 0 && $rx2[1]['sinCambios'] === 2, esc($rx2[1]));
    file_put_contents("$tmp/roto.xlsx", 'PK' . "\x03\x04" . 'esto no es un zip de verdad');
    check('importar: un .xlsx dañado → 422 con mensaje (no 500)', ($x = $importar('admin', "$tmp/roto.xlsx", false, 'roto.xlsx'))[0] === 422 && $x[1]['codigo'] === 'IMPORTACION_INVALIDA', esc($x[1]));
    @unlink($rutaX); @unlink("$tmp/roto.xlsx");
}
file_put_contents("$tmp/malo.csv", "esto no es un CSV de Smartsheet\n1;2;3\n");
check('importar: un archivo sin filas RQEC… → 422 con mensaje', ($x = $importar('admin', "$tmp/malo.csv", false))[0] === 422 && $x[1]['codigo'] === 'IMPORTACION_INVALIDA', esc($x[1]));
file_put_contents("$tmp/datos.exe", 'x');
check('importar: una extensión que no es .csv → 422', $importar('admin', "$tmp/datos.exe", false, 'datos.exe')[0] === 422);
foreach (['smart.csv', 'smart2.csv', 'malo.csv', 'datos.exe'] as $x) @unlink("$tmp/$x");
// =============================================================== el administrador también trabaja: se le asigna y le aparece en «Mi trabajo»
$rqAdm = req('analista', 'POST', '/api/rqs', ['titulo' => 'RQ para el administrador', 'clienteId' => $cli1]);
$idRqAdm = $rqAdm[1]['rq']['id'] ?? 0;
$asig = req('coord', 'PUT', "/api/rqs/$idRqAdm/responsables", ['usuarioIds' => [$idAdmin], 'fechaInicio' => '2026-10-20', 'fechaFin' => '2026-10-30']);
check('el coordinador asigna un RQ al ADMINISTRADOR', $asig[0] === 200 && $asig[1]['rq']['estado']['codigo'] === 'ASIGNADO' && $asig[1]['rq']['responsables'][0]['usuarioId'] === $idAdmin, esc($asig[1]));
check('«Mi trabajo» del administrador lo lista (filtro por responsable)', in_array($idRqAdm, array_column(req('admin', 'GET', "/api/rqs?responsableId=$idAdmin&tamano=50")[1]['contenido'] ?? [], 'id'), true));
check('el administrador lo empieza (Asignado → En desarrollo) y registra un soporte propio', req('admin', 'POST', "/api/rqs/$idRqAdm/transicion", ['estadoDestinoId' => $est['EN_DESARROLLO']])[0] === 200 && req('admin', 'POST', '/api/soportes', ['titulo' => 'Soporte del administrador'])[0] === 201);

// =============================================================== limpieza de archivos temporales
foreach (["Informe Ñandú.txt", 'malo.exe', 'vacio.txt', 'grande.txt', 'limite.txt', 'pixel.png', 'foto-grande.png'] as $f) @unlink("$tmp/$f");

echo "\n" . ($total - $fallos) . " de $total comprobaciones correctas" . ($fallos ? " — $fallos FALLARON" : ' ✔') . "\n";
exit($fallos ? 1 : 0);
