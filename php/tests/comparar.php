<?php
/**
 * Compara las respuestas GET del backend Java (referencia) con las de la API PHP, sobre la MISMA base de datos.
 * Uso: php tests/comparar.php [urlJava] [urlPhp]     (por defecto http://localhost:8080 y http://localhost:8081)
 * Requiere DEV_LOGIN activo en ambos (login con admin@dev.local).
 */
$java = rtrim($argv[1] ?? 'http://localhost:8080', '/');
$php = rtrim($argv[2] ?? 'http://localhost:8081', '/');

function http($metodo, $url, $token = null, $cuerpo = null)
{
    $ch = curl_init($url);
    $h = ['Accept: application/json'];
    if ($token) $h[] = "Authorization: Bearer $token";
    if ($cuerpo !== null) { $h[] = 'Content-Type: application/json'; curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($cuerpo)); }
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => $metodo, CURLOPT_HTTPHEADER => $h, CURLOPT_TIMEOUT => 60]);
    $r = curl_exec($ch);
    $s = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    return [$s, $r === '' ? null : json_decode($r, true)];
}

function token($base)
{
    list($s, $d) = http('POST', "$base/api/auth/dev-login", null, ['correo' => 'admin@dev.local']);
    if ($s !== 200) { fwrite(STDERR, "No se pudo iniciar sesión en $base (HTTP $s)\n"); exit(2); }
    return $d['token'];
}

/** Normaliza para comparar: fechas ISO a timestamp, claves ordenadas. */
function normalizar($v)
{
    if (is_array($v)) {
        $esLista = $v === [] || array_keys($v) === range(0, count($v) - 1);
        $r = array_map('normalizar', $v);
        unset($r['creadoPorId']); // dato que solo agrega la API PHP (permisos por RQ); el Java de referencia no lo trae
        if (!$esLista) ksort($r);
        // El orden de las transiciones del flujo no está definido en el backend Java: se compara como conjunto.
        if (!$esLista && isset($r['transiciones']) && is_array($r['transiciones'])) {
            usort($r['transiciones'], function ($a, $b) { return [$a['origenId'], $a['destinoId']] <=> [$b['origenId'], $b['destinoId']]; });
        }
        return $r;
    }
    if (is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/', $v)) {
        $t = new DateTime($v);
        return 'T:' . $t->format('Y-m-d H:i:s.u');
    }
    return $v;
}

function diferencias($a, $b, $ruta = '')
{
    $d = [];
    if (is_array($a) && is_array($b)) {
        foreach (array_unique(array_merge(array_keys($a), array_keys($b))) as $k) {
            if (!array_key_exists($k, $a)) $d[] = "$ruta/$k: solo en PHP";
            elseif (!array_key_exists($k, $b)) $d[] = "$ruta/$k: solo en Java";
            else $d = array_merge($d, diferencias($a[$k], $b[$k], "$ruta/$k"));
        }
    } elseif ($a !== $b) {
        $d[] = "$ruta: Java=" . json_encode($a, JSON_UNESCAPED_UNICODE) . " PHP=" . json_encode($b, JSON_UNESCAPED_UNICODE);
    }
    return $d;
}

$tj = token($java);
$tp = token($php);

list(, $rqs) = http('GET', "$java/api/rqs?tamano=200", $tj);
$primerRq = $rqs['contenido'][0]['id'] ?? null;

$rutas = [
    '/api/auth/config', '/api/auth/me', '/api/flujo', '/api/clientes', '/api/clientes?soloActivos=false',
    '/api/herramientas', '/api/herramientas?soloActivas=false', '/api/usuarios', '/api/usuarios?soloActivos=false', '/api/usuarios/roles',
    '/api/preferencias/fondo',
    '/api/rqs', '/api/rqs?tamano=2&pagina=1', '/api/rqs?orden=codigo&dir=asc', '/api/rqs?orden=cliente&dir=desc',
    '/api/rqs?orden=estado&dir=asc', '/api/rqs?q=test', '/api/rqs?q=%25', '/api/rqs?estadoId=2', '/api/rqs?estadoId=1&estadoId=2',
    '/api/rqs?clienteId=1', '/api/rqs?herramientaId=2', '/api/rqs?herramientaId=1&herramientaId=2', '/api/rqs?responsableId=5',
    '/api/rqs?desde=2026-10-01&hasta=2026-10-31', '/api/rqs/tablero', '/api/rqs/tablero?q=test&clienteId=1',
    '/api/rqs/calendario?desde=2026-10-01&hasta=2026-11-15', '/api/rqs/calendario?desde=2026-11-01&hasta=2026-11-30',
    '/api/rqs/calendario?desde=2026-10-01&hasta=2025-01-01',
    '/api/rqs/999999', '/api/notificaciones', '/api/notificaciones/no-leidas', '/api/actividad',
];
if ($primerRq) {
    foreach ($rqs['contenido'] as $r) {
        $id = $r['id'];
        array_push($rutas, "/api/rqs/$id", "/api/rqs/$id/historial", "/api/rqs/$id/comentarios", "/api/rqs/$id/checklist",
            "/api/rqs/$id/adjuntos", "/api/rqs/$id/impacto-eliminacion");
    }
}
array_push($rutas, '/api/paginas?ambito=COMPARTIDA', '/api/paginas?ambito=PRIVADA', '/api/paginas?ambito=RQ', '/api/paginas?q=a',
    '/api/solicitudes-eliminacion', '/api/papelera');

$ok = 0; $mal = 0;
foreach ($rutas as $ruta) {
    list($sj, $dj) = http('GET', $java . $ruta, $tj);
    list($sp, $dp) = http('GET', $php . $ruta, $tp);
    if ($sp === 404 && strpos($ruta, '/api/rqs/') === false && $sj === 200) { echo "PENDIENTE  $ruta (PHP aún no la implementa)\n"; continue; }
    $dif = [];
    if ($sj !== $sp) $dif[] = "estado HTTP: Java=$sj PHP=$sp";
    // Los mensajes de error pueden variar de redacción; en errores solo se compara el código.
    if ($sj >= 400 && $sp >= 400) {
        if (($dj['codigo'] ?? null) !== ($dp['codigo'] ?? null)) $dif[] = 'código de error: Java=' . ($dj['codigo'] ?? '-') . ' PHP=' . ($dp['codigo'] ?? '-');
    } else {
        $dif = array_merge($dif, diferencias(normalizar($dj), normalizar($dp)));
    }
    if ($dif) { $mal++; echo "DIFERENTE  $ruta\n"; foreach (array_slice($dif, 0, 6) as $x) echo "           - $x\n"; }
    else { $ok++; echo "igual      $ruta\n"; }
}
echo "\nIguales: $ok   Diferentes: $mal\n";
exit($mal ? 1 : 0);
