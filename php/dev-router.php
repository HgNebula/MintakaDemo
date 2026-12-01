<?php
// Enrutador SOLO para desarrollo con el servidor integrado de PHP: php -S localhost:8081 dev-router.php
$ruta = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if (strpos($ruta, '/api/') === 0 || $ruta === '/api') {
    require __DIR__ . '/api/index.php';
    return true;
}
return false;
