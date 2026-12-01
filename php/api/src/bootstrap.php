<?php
// Arranque común. Compatible con PHP 7.4+ (el servidor de destino puede ser más antiguo que el de desarrollo).

if (!function_exists('str_starts_with')) {
    function str_starts_with($h, $n) { return $n === '' || strpos($h, $n) === 0; }
}
if (!function_exists('str_contains')) {
    function str_contains($h, $n) { return $n === '' || strpos($h, $n) !== false; }
}

// Una clase por archivo, con el mismo nombre (sin namespaces: el proyecto es pequeño).
spl_autoload_register(function ($clase) {
    $archivo = __DIR__ . '/' . $clase . '.php';
    if (is_file($archivo)) require $archivo;
});

date_default_timezone_set(Config::get('TIMEZONE', 'America/Guayaquil'));
mb_internal_encoding('UTF-8');
