<?php
/**
 * Importa a MintakaRQ los requerimientos exportados de Smartsheet (CSV con «;» y codificación de Excel/Windows).
 * La misma lógica está en la pantalla de Administración (solo administrador); este script sirve para la línea de comandos.
 * El detalle de qué hace con cada fila está en php/api/src/ImportadorSmartsheet.php.
 *
 *   php importar-smartsheet.php <archivo.csv> [--aplicar] [--actualizar | --reemplazar-pruebas] [--cancelados=papelera|omitir] [--creador=<usuario>]
 *
 * SIN --aplicar es un ENSAYO: hace todo dentro de una transacción, muestra el informe y la deshace (no queda nada en la base).
 * --actualizar: vuelve a importar una hoja ya cargada (los RQs existentes se actualizan, los nuevos se crean).
 * --reemplazar-pruebas: BORRA los RQs existentes con esos códigos y los crea de cero (solo para datos de prueba).
 * Usa la misma conexión que la API (variables DB_* o api/config.local.php), así que ejecútalo apuntando a la base de pruebas primero.
 */

require __DIR__ . '/../api/src/Config.php';
require __DIR__ . '/../api/src/bootstrap.php';

$archivo = null; $aplicar = false; $reemplazar = false; $actualizar = false; $cancelados = 'papelera'; $creadorLogin = null;
foreach (array_slice($argv, 1) as $a) {
    if ($a === '--aplicar') $aplicar = true;
    elseif ($a === '--reemplazar-pruebas') $reemplazar = true;
    elseif ($a === '--actualizar') $actualizar = true;
    elseif (strpos($a, '--cancelados=') === 0) $cancelados = substr($a, 13);
    elseif (strpos($a, '--creador=') === 0) $creadorLogin = mb_strtolower(substr($a, 10));
    elseif ($archivo === null) $archivo = $a;
}
if (!$archivo || !is_file($archivo) || !in_array($cancelados, ['papelera', 'omitir'], true)) {
    fwrite(STDERR, "Uso: php importar-smartsheet.php <archivo.csv> [--aplicar] [--actualizar | --reemplazar-pruebas] [--cancelados=papelera|omitir] [--creador=<usuario>]\n");
    exit(2);
}

try {
    $admins = array_map('mb_strtolower', Config::lista('ADMIN_EMAILS'));
    $login = $creadorLogin ?: ($admins[0] ?? null);
    $creador = $login ? Db::una('SELECT id, correo, nombre FROM usuarios WHERE LOWER(correo) = ?', [$login]) : null;
    if (!$creador) throw new RuntimeException('No encuentro al usuario creador (' . ($login ?: 'ninguno') . '). Indica --creador=<usuario>.');

    $i = ImportadorSmartsheet::ejecutar((string) file_get_contents($archivo), ['aplicar' => $aplicar, 'actualizar' => $actualizar, 'reemplazar' => $reemplazar, 'cancelados' => $cancelados, 'creador' => $creador]);

    echo "\n=== " . ($i['aplicado'] ? 'IMPORTACIÓN APLICADA' : 'ENSAYO (no se guarda nada)') . " ===\n";
    echo 'Archivo: ' . basename($archivo) . ' · filas con código: ' . $i['filas'] . "\n";
    if ($i['borrados']) echo '• Se borraron ' . count($i['borrados']) . ' RQs previos con los mismos códigos: ' . implode(', ', array_slice($i['borrados'], 0, 8)) . (count($i['borrados']) > 8 ? '…' : '') . "\n";
    if ($actualizar) {
        echo 'Actualizados con cambios: ' . $i['actualizados'] . ' · sin cambios: ' . $i['sinCambios'] . "\n";
        foreach (array_slice($i['detalleCambios'], 0, 60) as $x) echo "   ~ $x\n";
        if (count($i['detalleCambios']) > 60) echo '   … y ' . (count($i['detalleCambios']) - 60) . " más\n";
    }
    echo "RQs importados (nuevos): {$i['nuevos']} (omitidos: {$i['omitidos']}; a la papelera por cancelados: {$i['papelera']}) · comentarios: {$i['comentarios']}\n";
    echo 'Por estado: ' . json_encode($i['porEstado'], JSON_UNESCAPED_UNICODE) . "\n";
    echo 'Contador de códigos: ' . $i['contador'] . "\n";
    echo 'Clientes nuevos (' . count($i['clientesNuevos']) . "):\n"; foreach ($i['clientesNuevos'] as $x) echo "   - $x\n";
    echo 'Personas creadas DESACTIVADAS (' . count($i['personasCreadas']) . "):\n"; foreach ($i['personasCreadas'] as $x) echo "   - $x\n";
    if ($i['cierresAdministrativos']) echo 'Cierres administrativos (Terminado sin responsable ni fechas; sin fecha de entrega inventada): ' . $i['cierresAdministrativos'] . "\n";
    if ($i['pendientesViejos']) echo 'Pendientes SIN responsable y con más de 90 días (el coordinador debería decidir si siguen vigentes o se cancelan): ' . count($i['pendientesViejos']) . ' → ' . implode(', ', array_slice($i['pendientesViejos'], 0, 40)) . (count($i['pendientesViejos']) > 40 ? '…' : '') . "\n";
    echo 'Avisos (' . count($i['avisos']) . "):\n"; foreach ($i['avisos'] as $x) echo "   ! $x\n";
    echo $i['aplicado'] ? "\nCambios CONFIRMADOS en la base.\n" : "\nEnsayo terminado: se deshizo todo. Repite con --aplicar para guardar.\n";
} catch (Throwable $e) {
    fwrite(STDERR, "\nERROR: " . $e->getMessage() . "\nSe deshizo todo; no cambió nada en la base.\n");
    exit(1);
}
