<?php
/**
 * Prueba el cliente de Azure Blob Storage contra la cuenta REAL (necesita AZURE_STORAGE_CONNECTION_STRING en el entorno).
 * Sube un archivo de prueba, lo lee, comprueba nombres y rutas, y lo borra. No deja nada.
 * Uso: php tests/azure.php
 */
require __DIR__ . '/../api/src/Config.php';
require __DIR__ . '/../api/src/bootstrap.php';

$ok = 0; $fallos = 0;
function check($n, $c, $d = '') { global $ok, $fallos; if ($c) { $ok++; } else { $fallos++; echo "FALLO  $n  $d\n"; } }

putenv('AZURE_STORAGE_CONTAINER=gestion-rq');
$az = new AlmacenamientoAzure();
$tmp = tempnam(sys_get_temp_dir(), 'mq');
$texto = "prueba de Azure desde PHP — áéí ñ\n" . str_repeat('x', 100000);
file_put_contents($tmp, $texto);

$clave = $az->guardar($tmp, 'Cliente Ñoño & Cía/RQEC9999999', 'Informe Ñandú (final) v2.txt');
check('la clave es una ruta cliente/RQ/id-nombre sin tildes ni espacios', preg_match('#^Cliente-No[\w.-]*-C[\w.-]*/RQEC9999999/[0-9a-f]{8}-Informe-Nandu-final-v2\.txt$#', $clave) === 1, $clave);
check('la clave cabe en la columna (120)', strlen($clave) <= 120, strlen($clave));
check('se lee el mismo contenido', $az->contenido($clave) === $texto);

$largo = $az->guardar($tmp, str_repeat('cliente-muy-largo-', 10) . '/' . str_repeat('rq', 30), str_repeat('nombre-', 30) . '.pdf');
check('claves con tramos largos se recortan a ≤120 y conservan la extensión', strlen($largo) <= 120 && substr($largo, -4) === '.pdf', $largo . ' (' . strlen($largo) . ')');
$az->eliminar($largo);

$sinCarpeta = $az->guardar($tmp, null, 'x.png');
check('imagen sin carpeta: la clave es un UUID y vive en imagenes/', preg_match('/^[0-9a-f-]{36}$/', $sinCarpeta) === 1, $sinCarpeta);
check('imagen sin carpeta se lee', $az->contenido($sinCarpeta) === $texto);
$az->eliminar($sinCarpeta);

$az->eliminar($clave);
$borrado = false;
try { $az->contenido($clave); } catch (NegocioException $e) { $borrado = $e->status === 404; }
check('tras eliminar, leer da 404', $borrado);
$az->eliminar($clave); // eliminar dos veces no falla
check('eliminar algo que ya no existe no falla', true);

unlink($tmp);
echo ($ok) . " de " . ($ok + $fallos) . " comprobaciones de Azure correctas" . ($fallos ? " — $fallos FALLARON" : ' ✔') . "\n";
exit($fallos ? 1 : 0);
