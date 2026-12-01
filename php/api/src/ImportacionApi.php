<?php

/**
 * POST /api/importaciones/smartsheet (solo administrador): sube el Excel (.xlsx) o el CSV exportado de Smartsheet y sincroniza los RQs. El nombre del archivo no importa.
 * Campos (multipart): «archivo» (el .xlsx o el CSV), «aplicar» ('1' guarda; cualquier otro valor es un ENSAYO que no cambia nada), «cancelados» ('papelera'|'omitir').
 * Siempre actualiza lo que ya existe y crea lo nuevo (nunca borra RQs). La lógica está en ImportadorSmartsheet.
 */
class ImportacionApi
{
    const MAX_BYTES = 5 * 1024 * 1024;

    public static function smartsheet($p, $u)
    {
        if (function_exists('set_time_limit')) @set_time_limit(300); // 190 RQs tardan unos segundos; se deja margen por si la base va lenta
        $f = $_FILES['archivo'] ?? null;
        if (!$f || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) throw NegocioException::validacion(['archivo' => 'sube el archivo exportado de Smartsheet (.xlsx o .csv)']);
        if ((int) $f['size'] <= 0) throw NegocioException::invalido('ARCHIVO_VACIO', 'El archivo está vacío');
        if ((int) $f['size'] > self::MAX_BYTES) throw NegocioException::invalido('ARCHIVO_GRANDE', 'El archivo supera 5 MB: ¿es el CSV de la hoja?');
        $ext = strtolower(pathinfo((string) $f['name'], PATHINFO_EXTENSION));
        if (!in_array($ext, ['xlsx', 'csv', 'txt'], true)) throw NegocioException::invalido('EXTENSION_NO_PERMITIDA', 'Sube el Excel (.xlsx) que exporta Smartsheet, o un CSV. El nombre del archivo da igual.');
        $cancelados = ($_POST['cancelados'] ?? 'papelera') === 'omitir' ? 'omitir' : 'papelera';
        $aplicar = ($_POST['aplicar'] ?? '0') === '1';

        try {
            $informe = ImportadorSmartsheet::ejecutar((string) file_get_contents($f['tmp_name']), [
                'aplicar' => $aplicar, 'actualizar' => true, 'reemplazar' => false, 'cancelados' => $cancelados,
                'creador' => ['id' => (int) $u['id'], 'correo' => $u['correo'], 'nombre' => $u['nombre']],
            ]);
        } catch (RuntimeException $e) { // problemas del archivo o de la base de datos que se pueden explicar: no queda nada guardado
            throw NegocioException::invalido('IMPORTACION_INVALIDA', $e->getMessage());
        }
        Http::json($informe);
    }
}
