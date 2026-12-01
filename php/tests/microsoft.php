<?php
/**
 * Prueba la validación del id_token de Microsoft (Microsoft.php) sin necesidad de iniciar sesión:
 *  1) con un par de claves RSA propio y tokens fabricados (válidos y con los ataques típicos);
 *  2) con las claves REALES que publica Microsoft para el tenant (comprueba que se convierten a PEM y OpenSSL las acepta).
 * Uso: AZURE_TENANT_ID=… AZURE_CLIENT_ID=… php tests/microsoft.php
 */
require __DIR__ . '/../api/src/Config.php';
require __DIR__ . '/../api/src/bootstrap.php';

$tenant = getenv('AZURE_TENANT_ID') ?: '11111111-1111-1111-1111-111111111111';
$cliente = getenv('AZURE_CLIENT_ID') ?: '22222222-2222-2222-2222-222222222222';
putenv("AZURE_TENANT_ID=$tenant");
putenv("AZURE_CLIENT_ID=$cliente");

$ok = 0; $fallos = 0;
function check($n, $c, $d = '') { global $ok, $fallos; if ($c) $ok++; else { $fallos++; echo "FALLO  $n  $d\n"; } }
function b64($s) { return Jwt::b64($s); }

// --- claves propias (en Windows/XAMPP OpenSSL necesita saber dónde está su openssl.cnf)
$cnf = getenv('OPENSSL_CONF') ?: null;
foreach (['C:/xampp/php/extras/ssl/openssl.cnf', 'C:/xampp/apache/conf/openssl.cnf', '/etc/ssl/openssl.cnf'] as $c) if (!$cnf && is_file($c)) $cnf = $c;
$opcionesRsa = ['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA] + ($cnf ? ['config' => $cnf] : []);
$clave = openssl_pkey_new($opcionesRsa);
$det = openssl_pkey_get_details($clave);
$jwk = ['kty' => 'RSA', 'kid' => 'clave-de-prueba', 'use' => 'sig', 'n' => b64($det['rsa']['n']), 'e' => b64($det['rsa']['e'])];
Microsoft::$jwksPrueba = ['keys' => [$jwk]];

function fabricar($clave, array $claims, $kid = 'clave-de-prueba', $alg = 'RS256', $firmarCon = null)
{
    $cab = b64(json_encode(['alg' => $alg, 'typ' => 'JWT', 'kid' => $kid]));
    $cuerpo = b64(json_encode($claims));
    if ($alg === 'RS256') {
        openssl_sign("$cab.$cuerpo", $firma, $firmarCon ?: $clave, OPENSSL_ALGO_SHA256);
    } elseif ($alg === 'none') {
        $firma = '';
    } else {
        $firma = hash_hmac('sha256', "$cab.$cuerpo", 'x', true);
    }
    return "$cab.$cuerpo." . b64($firma);
}
function claimsOk(array $extra = [])
{
    global $tenant, $cliente;
    return array_merge([
        'iss' => "https://login.microsoftonline.com/$tenant/v2.0", 'aud' => $cliente, 'exp' => time() + 3600, 'nbf' => time() - 10,
        'oid' => 'oid-123', 'preferred_username' => 'Maria.Lopez@empresa.com', 'name' => 'María López',
    ], $extra);
}
function rechaza($token, $codigo = 'TOKEN_INVALIDO')
{
    try { Microsoft::validar($token); return false; } catch (NegocioException $e) { return $e->codigo === $codigo; }
}

$id = Microsoft::validar(fabricar($clave, claimsOk()));
check('token válido: correo en minúsculas, nombre y oid', $id['correo'] === 'maria.lopez@empresa.com' && $id['nombre'] === 'María López' && $id['oid'] === 'oid-123', json_encode($id));
check('sin "preferred_username" usa "email"', Microsoft::validar(fabricar($clave, array_diff_key(claimsOk(['email' => 'otro@empresa.com']), ['preferred_username' => 1])))['correo'] === 'otro@empresa.com');
check('sin correo → TOKEN_INVALIDO', rechaza(fabricar($clave, array_diff_key(claimsOk(), ['preferred_username' => 1]))));
check('sin nombre usa el correo', strtolower(Microsoft::validar(fabricar($clave, array_diff_key(claimsOk(), ['name' => 1])))['nombre']) === 'maria.lopez@empresa.com');
check('audiencia = lista que contiene el client id', Microsoft::validar(fabricar($clave, claimsOk(['aud' => ['otra', $cliente]])))['oid'] === 'oid-123');
check('audiencia de OTRA aplicación → rechazado', rechaza(fabricar($clave, claimsOk(['aud' => '00000000-0000-0000-0000-000000000000']))));
check('emisor de OTRO tenant → rechazado', rechaza(fabricar($clave, claimsOk(['iss' => 'https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0']))));
check('emisor que no es Microsoft → rechazado', rechaza(fabricar($clave, claimsOk(['iss' => 'https://malo.example.com/v2.0']))));
check('token vencido → rechazado', rechaza(fabricar($clave, claimsOk(['exp' => time() - 600]))));
check('vencido hace 30 s se tolera (desfase de reloj)', Microsoft::validar(fabricar($clave, claimsOk(['exp' => time() - 30])))['oid'] === 'oid-123');
check('todavía no válido (nbf futuro) → rechazado', rechaza(fabricar($clave, claimsOk(['nbf' => time() + 3600]))));
check('sin exp → rechazado', rechaza(fabricar($clave, array_diff_key(claimsOk(), ['exp' => 1]))));

$otra = openssl_pkey_new($opcionesRsa);
check('firmado con OTRA clave (misma kid) → rechazado', rechaza(fabricar($clave, claimsOk(), 'clave-de-prueba', 'RS256', $otra)));
check('kid desconocida → rechazado', rechaza(fabricar($clave, claimsOk(), 'otra-kid')));
check('algoritmo "none" → rechazado', rechaza(fabricar($clave, claimsOk(), 'clave-de-prueba', 'none')));
check('algoritmo HS256 (confusión de algoritmo) → rechazado', rechaza(fabricar($clave, claimsOk(), 'clave-de-prueba', 'HS256')));
$valido = fabricar($clave, claimsOk());
$partes = explode('.', $valido);
$manipulado = $partes[0] . '.' . b64(json_encode(claimsOk(['preferred_username' => 'jefe@empresa.com']))) . '.' . $partes[2];
check('contenido manipulado con la firma original → rechazado', rechaza($manipulado));
check('basura / vacío / partes de menos → rechazado', rechaza('abc') && rechaza('') && rechaza('a.b'));
check('firma truncada → rechazado', rechaza(substr($valido, 0, -10)));

// --- sin configurar
putenv('AZURE_TENANT_ID'); putenv('AZURE_CLIENT_ID');
check('sin tenant/client configurados el login Microsoft queda deshabilitado', !Microsoft::habilitado() && rechaza($valido, 'MICROSOFT_NO_CONFIGURADO'));
putenv("AZURE_TENANT_ID=$tenant"); putenv("AZURE_CLIENT_ID=$cliente");

// --- claves REALES de Microsoft: descarga, conversión a PEM y aceptación por OpenSSL
Microsoft::$jwksPrueba = null;
$real = json_decode((string) @file_get_contents("https://login.microsoftonline.com/common/discovery/v2.0/keys"), true);
check('Microsoft publica claves para el tenant', !empty($real['keys']), 'sin respuesta de Microsoft (¿sin internet?)');
$buenas = 0;
foreach ($real['keys'] ?? [] as $k) {
    if (($k['kty'] ?? '') !== 'RSA') continue;
    $pem = Microsoft::pem($k['n'], $k['e']);
    $pub = $pem ? openssl_pkey_get_public($pem) : false;
    if ($pub && (openssl_pkey_get_details($pub)['bits'] ?? 0) >= 2048) $buenas++;
}
check('todas las claves RSA reales se convierten a PEM y OpenSSL las acepta', $buenas > 0 && $buenas === count(array_filter($real['keys'] ?? [], function ($k) { return ($k['kty'] ?? '') === 'RSA'; })), "$buenas aceptadas");
// Una firma real inventada debe ser rechazada (la clave se localiza por kid real, pero la firma no coincide)
$kidReal = $real['keys'][0]['kid'] ?? 'x';
Microsoft::$jwksPrueba = $real; // usa las claves reales de Microsoft (publicas) sin depender de un tenant concreto
check('token con kid real pero firma falsa → rechazado', rechaza(fabricar($clave, claimsOk(), $kidReal)));

echo "$ok de " . ($ok + $fallos) . " comprobaciones de Microsoft correctas" . ($fallos ? " — $fallos FALLARON" : ' ✔') . "\n";
exit($fallos ? 1 : 0);
