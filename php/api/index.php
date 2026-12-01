<?php
// Punto de entrada único de la API (todo /api/* llega aquí por reescritura de URL).

require_once __DIR__ . '/src/Config.php';
require_once __DIR__ . '/src/bootstrap.php';

// Nada de HTML de error de PHP en las respuestas: todo es JSON.
ini_set('display_errors', '0');
error_reporting(E_ALL);

try {
    $metodo = Http::metodo();
    $origen = Http::cabecera('Origin');
    $permitidos = Config::lista('CORS_ORIGINS');
    if ($origen !== null && in_array($origen, $permitidos, true)) {
        header('Access-Control-Allow-Origin: ' . $origen);
        header('Vary: Origin');
        header('Access-Control-Allow-Headers: Authorization, Content-Type');
        header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
        header('Access-Control-Expose-Headers: Content-Disposition');
    }
    if ($metodo === 'OPTIONS') Http::sinContenido(204);

    $router = require __DIR__ . '/src/rutas.php';
    $router->despachar($metodo, Http::ruta());
} catch (NegocioException $e) {
    Http::error($e->status, $e->codigo, $e->getMessage(), $e->campos);
} catch (PDOException $e) {
    $sqlstate = (string) $e->getCode();
    $mysql = isset($e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0;
    if ($sqlstate === '23000') {
        error_log('Violación de integridad: ' . $e->getMessage());
        Http::error(409, 'INTEGRIDAD', 'La operación viola una restricción de datos (duplicado o referencia inválida)');
    }
    if ($mysql === 1213 || $mysql === 1205) { // deadlock / espera de bloqueo agotada: dos cambios simultáneos al mismo dato
        Http::error(409, 'CONFLICTO_VERSION', 'Alguien más modificó este registro. Recarga e inténtalo de nuevo.');
    }
    error_log('Error de base de datos: ' . $e->getMessage());
    Http::error(500, 'ERROR_INTERNO', 'Error interno del servidor');
} catch (Throwable $e) {
    error_log('Error no controlado: ' . $e->getMessage() . ' en ' . $e->getFile() . ':' . $e->getLine());
    Http::error(500, 'ERROR_INTERNO', 'Error interno del servidor');
}
