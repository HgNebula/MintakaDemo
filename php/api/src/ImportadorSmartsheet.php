<?php

/**
 * Importa a MintakaRQ los requerimientos exportados de Smartsheet: el Excel (.xlsx) tal como lo baja Smartsheet, o un CSV (con «;» o «,»).
 * Lo usan la pantalla de Administración (solo administrador) y el script de línea de comandos php/herramientas/importar-smartsheet.php.
 *
 * Todo ocurre dentro de una transacción: con `aplicar` = false es un ENSAYO (se hace todo, se arma el informe y se deshace).
 *
 * Con `actualizar` los RQs que ya existen (mismo código) se ACTUALIZAN con lo que diga la hoja (estado, fechas, responsables, cliente,
 * herramientas, papelera, cierre) conservando todo lo demás (especificación, checklist, comentarios, fases, soportes); los que no existen se
 * crean. Cada cambio de estado queda en el historial. Sin `actualizar`, un código ya existente es un error (y `reemplazar`, solo para datos
 * de prueba, los borra antes de crearlos de cero).
 *
 * Qué hace con cada fila:
 *  - Código: se conserva (RQEC0000123) y el contador de la plataforma se adelanta al más alto.
 *  - Título: la primera línea de la descripción (recortada); la descripción completa, «Solicitado por», correo, dirección, entrega,
 *    duración y avance van a la especificación del RQ.
 *  - Cliente y herramientas: se unifican mayúsculas/minúsculas y se crean en el catálogo los clientes que falten.
 *  - Asignado a: por nombre o correo; quienes no existen en la plataforma se crean DESACTIVADOS (sin acceso, solo para el historial).
 *  - Estado: Terminado→Terminado, Calidad→En Calidad, Proceso→En desarrollo, Pausa→En desarrollo (con nota), Pendiente→Asignado si ya tiene
 *    responsable y fechas (si no, Pendiente), Cancelado→papelera (restaurable) o se omite. Un Calidad/Proceso/Pausa sin responsable o sin
 *    fechas entra Pendiente con una nota. Un Terminado sin responsable ni fechas es un «cierre administrativo»: no se inventa fecha de entrega.
 *  - Fecha y hora de registro → fecha de creación (hora de Ecuador pasada a UTC). Entrega → fecha real de cierre de los Terminados.
 *  - Comentarios → un comentario del RQ (se omite el texto automático «Cargado desde antigua hoja de SmartSheet…»).
 */
class ImportadorSmartsheet
{
    // ------------------------------------------------------------------ utilidades
    private static function sinAcentos($s)
    {
        return strtr(mb_strtolower($s), ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n']);
    }

    private static function norm($s) { return trim(preg_replace('/\s+/u', ' ', self::sinAcentos($s))); }

    /** Para comparar nombres de usuario sin importar espacios ni signos: «pedro salazar» = «pedrosalazar». */
    private static function compacto($s) { return preg_replace('/[^a-z0-9]/', '', self::norm($s)); }

    private static function limpio($s) { return trim(preg_replace('/[ \t]+/u', ' ', str_replace("\r", '', (string) $s))); }

    /** «11/12/25 8:30 AM» o «11/05/25» (mes/día/año) → [año, mes, día, hora, minuto] o null. */
    private static function partesFecha($s)
    {
        $s = trim((string) $s);
        if (!preg_match('#^(\d{1,2})/(\d{1,2})/(\d{2,4})(?:\s+(\d{1,2}):(\d{2})\s*(AM|PM)?)?$#i', $s, $m)) return null;
        $anio = (int) $m[3]; if ($anio < 100) $anio += 2000;
        $h = isset($m[4]) && $m[4] !== '' ? (int) $m[4] : 12;
        $mi = isset($m[5]) && $m[5] !== '' ? (int) $m[5] : 0;
        if (!empty($m[6])) { $ap = strtoupper($m[6]); if ($ap === 'PM' && $h < 12) $h += 12; if ($ap === 'AM' && $h === 12) $h = 0; }
        if (!checkdate((int) $m[1], (int) $m[2], $anio)) return null;
        return [$anio, (int) $m[1], (int) $m[2], $h, $mi];
    }

    private static function fechaSolo($s) { $p = self::partesFecha($s); return $p ? sprintf('%04d-%02d-%02d', $p[0], $p[1], $p[2]) : null; }

    /** Hora local de Ecuador (UTC-5, sin horario de verano) → «Y-m-d H:i:s» en UTC. */
    private static function utcDesdeEcuador($s)
    {
        $p = self::partesFecha($s);
        return $p ? gmdate('Y-m-d H:i:s', gmmktime($p[3], $p[4], 0, $p[1], $p[2], $p[0]) + 5 * 3600) : null;
    }

    /** Qué columna del CSV es cada dato: se buscan por el NOMBRE de la cabecera (así da igual el orden o que falten columnas extra); si no, por posición. */
    private static function columnas(array $cabecera)
    {
        $patrones = [
            'codigo' => '/codigo.*requerimiento|^codigo$/', 'registro' => '/fecha.*registro/', 'solicitante' => '/^solicitado/', 'email' => '/^(email|correo)/',
            'direccion' => '/^direccion/', 'cliente' => '/^cliente/', 'descripcion' => '/^descripcion/', 'herramientas' => '/^herramienta/', 'inicio' => '/^fecha inicio/',
            'fin' => '/^fecha fin/', 'duracion' => '/^duracion/', 'avance' => '/^avance/', 'entrega' => '/^entrega/', 'asignado' => '/^asignado/', 'estado' => '/^estado$/', 'comentarios' => '/^comentario/',
        ];
        $posicion = ['codigo' => 1, 'registro' => 2, 'solicitante' => 3, 'email' => 4, 'direccion' => 5, 'cliente' => 6, 'descripcion' => 7, 'herramientas' => 8, 'inicio' => 9,
            'fin' => 10, 'duracion' => 11, 'avance' => 12, 'entrega' => 13, 'asignado' => 14, 'estado' => 15, 'comentarios' => 16];
        $idx = [];
        foreach ($patrones as $campo => $re) {
            foreach ($cabecera as $n => $nombre) {
                if (preg_match($re, self::norm((string) $nombre))) { $idx[$campo] = $n; break; }
            }
        }
        // sin cabeceras reconocibles (o faltan las imprescindibles) se usa el orden habitual de la hoja
        if (!isset($idx['codigo']) || !isset($idx['estado'])) return $posicion;
        return $idx + array_fill_keys(array_keys($posicion), -1); // lo que no esté en la cabecera queda vacío
    }

    // ------------------------------------------------------------------ lectura de Excel (.xlsx) sin librerías
    // Un .xlsx es un ZIP con XML dentro. Se lee con funciones básicas de PHP (zlib + SimpleXML), sin ZipArchive ni Composer.

    /** Índice de un ZIP: nombre => [método, tamaño comprimido, tamaño real, posición de la cabecera local]. */
    private static function zipIndice($b)
    {
        $pos = strrpos($b, "PK\x05\x06");
        if ($pos === false || strlen($b) < $pos + 22) throw new RuntimeException('El archivo no es un Excel (.xlsx) válido.');
        $total = unpack('v', substr($b, $pos + 10, 2))[1];
        $p = unpack('V', substr($b, $pos + 16, 4))[1];
        $idx = [];
        for ($k = 0; $k < $total; $k++) {
            if (substr($b, $p, 4) !== "PK\x01\x02") break;
            $metodo = unpack('v', substr($b, $p + 10, 2))[1];
            $comp = unpack('V', substr($b, $p + 20, 4))[1];
            $tam = unpack('V', substr($b, $p + 24, 4))[1];
            $nl = unpack('v', substr($b, $p + 28, 2))[1];
            $el = unpack('v', substr($b, $p + 30, 2))[1];
            $cl = unpack('v', substr($b, $p + 32, 2))[1];
            $lo = unpack('V', substr($b, $p + 42, 4))[1];
            $idx[substr($b, $p + 46, $nl)] = [$metodo, $comp, $tam, $lo];
            $p += 46 + $nl + $el + $cl;
        }
        return $idx;
    }

    private static function zipContenido($b, array $idx, $nombre)
    {
        if (!isset($idx[$nombre])) return null;
        [$metodo, $comp, $tam, $lo] = $idx[$nombre];
        if ($tam > 60 * 1024 * 1024) throw new RuntimeException('El Excel es demasiado grande.');
        $nl = unpack('v', substr($b, $lo + 26, 2))[1];
        $el = unpack('v', substr($b, $lo + 28, 2))[1];
        $datos = substr($b, $lo + 30 + $nl + $el, $comp);
        if ($metodo === 0) return $datos;
        if ($metodo === 8 && function_exists('gzinflate')) { $r = @gzinflate($datos, 60 * 1024 * 1024); if ($r !== false) return $r; }
        throw new RuntimeException('No se pudo descomprimir el Excel (formato no admitido).');
    }

    private static function xml($texto)
    {
        if (!function_exists('simplexml_load_string')) throw new RuntimeException('Este servidor no puede leer Excel (falta SimpleXML): guarda el archivo como CSV.');
        $x = @simplexml_load_string($texto, 'SimpleXMLElement', LIBXML_NONET | LIBXML_NOCDATA);
        if ($x === false) throw new RuntimeException('El Excel está dañado o no es un .xlsx.');
        return $x;
    }

    /** ¿Este formato numérico de Excel es de fecha u hora? */
    private static function formatoFecha($id, $codigo)
    {
        if (($id >= 14 && $id <= 22) || ($id >= 27 && $id <= 36) || ($id >= 45 && $id <= 47) || ($id >= 50 && $id <= 58)) return true;
        if ($codigo === null) return false;
        $c = preg_replace('/"[^"]*"|\[[^\]]*\]|\\\\.|_.|\*./', '', $codigo);
        return (bool) preg_match('/[ymdhs]/i', $c);
    }

    /** Número de Excel (días desde 1900) → texto «m/d/Y» o «m/d/Y h:mm AM/PM», el mismo formato que trae el CSV de Smartsheet. */
    private static function fechaDeExcel($valor)
    {
        $dias = floor($valor);
        $seg = (int) round(($valor - $dias) * 86400);
        $ts = (int) (($dias - 25569) * 86400) + $seg;
        return $seg > 0 ? gmdate('n/j/Y g:i A', $ts) : gmdate('n/j/Y', $ts);
    }

    private static function textoRico($si)
    {
        if (isset($si->t)) return (string) $si->t;
        $t = '';
        foreach ($si->r as $r) $t .= (string) $r->t;
        return $t;
    }

    /** Primera hoja de un .xlsx → matriz de textos (filas × columnas). */
    public static function matrizXlsx($bytes)
    {
        $idx = self::zipIndice($bytes);
        $compartidas = [];
        if (($ss = self::zipContenido($bytes, $idx, 'xl/sharedStrings.xml')) !== null) {
            foreach (self::xml($ss)->si as $si) $compartidas[] = self::textoRico($si);
        }
        // qué formatos de celda son fechas
        $esFecha = [];
        if (($st = self::zipContenido($bytes, $idx, 'xl/styles.xml')) !== null) {
            $sx = self::xml($st);
            $codigos = [];
            if (isset($sx->numFmts)) foreach ($sx->numFmts->numFmt as $nf) $codigos[(int) $nf['numFmtId']] = (string) $nf['formatCode'];
            $n = 0;
            if (isset($sx->cellXfs)) foreach ($sx->cellXfs->xf as $xf) { $id = (int) $xf['numFmtId']; $esFecha[$n++] = self::formatoFecha($id, $codigos[$id] ?? null); }
        }
        // ruta de la primera hoja (según el libro; si no, la habitual)
        $hoja = 'xl/worksheets/sheet1.xml';
        if (($wb = self::zipContenido($bytes, $idx, 'xl/workbook.xml')) !== null && ($rels = self::zipContenido($bytes, $idx, 'xl/_rels/workbook.xml.rels')) !== null) {
            $w = self::xml($wb);
            $rid = '';
            if (isset($w->sheets->sheet[0])) $rid = (string) $w->sheets->sheet[0]->attributes('http://schemas.openxmlformats.org/officeDocument/2006/relationships')['id'];
            foreach (self::xml($rels)->Relationship as $r) if ($rid !== '' && (string) $r['Id'] === $rid) { $t = (string) $r['Target']; $hoja = ltrim(strpos($t, '/') === 0 ? $t : 'xl/' . $t, '/'); }
        }
        $cuerpo = self::zipContenido($bytes, $idx, $hoja);
        if ($cuerpo === null) throw new RuntimeException('No encontré la hoja de datos dentro del Excel.');
        $x = self::xml($cuerpo);
        $matriz = []; $ancho = 0; $nFila = 0;
        foreach ($x->sheetData->row as $fila) {
            $r = isset($fila['r']) ? (int) $fila['r'] - 1 : $nFila;
            $cel = [];
            $col = 0;
            foreach ($fila->c as $c) {
                if (isset($c['r']) && preg_match('/^([A-Z]+)/', (string) $c['r'], $m)) { $col = 0; foreach (str_split($m[1]) as $ch) $col = $col * 26 + (ord($ch) - 64); $col--; }
                $tipo = (string) $c['t']; $v = (string) $c->v;
                if ($tipo === 's') $txt = $compartidas[(int) $v] ?? '';
                elseif ($tipo === 'inlineStr') $txt = isset($c->is) ? self::textoRico($c->is) : '';
                elseif ($tipo === 'b') $txt = $v === '1' ? 'TRUE' : 'FALSE';
                elseif ($tipo === 'e') $txt = '';
                elseif ($tipo === 'str' || $v === '' || !is_numeric($v)) $txt = $v;
                elseif (!empty($esFecha[(int) $c['s']])) $txt = self::fechaDeExcel((float) $v);
                else $txt = (string) (0 + $v);
                $cel[$col] = $txt;
                $ancho = max($ancho, $col + 1);
                $col++;
            }
            $matriz[$r] = $cel;
            $nFila = $r + 1;
        }
        $res = [];
        for ($i = 0; $i < $nFila; $i++) {
            $f = $matriz[$i] ?? [];
            $lineal = [];
            for ($k = 0; $k < $ancho; $k++) $lineal[] = $f[$k] ?? '';
            $res[] = $lineal;
        }
        return $res;
    }

    /** CSV (Windows-1252 o UTF-8; separado por «;» o por «,») → matriz de textos. */
    private static function matrizCsv($crudo)
    {
        if (!mb_check_encoding($crudo, 'UTF-8')) $crudo = mb_convert_encoding($crudo, 'UTF-8', 'Windows-1252');
        $crudo = preg_replace('/^\xEF\xBB\xBF/', '', $crudo);
        $primera = (string) strtok($crudo, "\n");
        $sep = substr_count($primera, ';') >= substr_count($primera, ',') ? ';' : ','; // Excel en español separa con «;»; el CSV directo, con «,»
        $tmp = fopen('php://temp', 'r+'); fwrite($tmp, $crudo); rewind($tmp);
        $m = [];
        while (($c = fgetcsv($tmp, 0, $sep, '"', '')) !== false) $m[] = $c;
        fclose($tmp);
        return $m;
    }

    /** Contenido de un archivo exportado de Smartsheet: Excel (.xlsx) o CSV → filas con los datos que importan. */
    public static function leer($crudo)
    {
        $matriz = strncmp($crudo, "PK\x03\x04", 4) === 0 ? self::matrizXlsx($crudo) : self::matrizCsv($crudo);
        // la cabecera es la primera fila (de las 15 primeras) que trae las columnas «Código requerimiento» y «Estado»; si no, la primera
        $h = 0;
        foreach (array_slice($matriz, 0, 15, true) as $n => $fila) {
            $nombres = array_map([self::class, 'norm'], array_map('strval', $fila));
            if (count(preg_grep('/codigo.*requerimiento/', $nombres)) && count(preg_grep('/^estado$/', $nombres))) { $h = $n; break; }
        }
        $cabecera = $matriz[$h] ?? [];
        $ix = self::columnas($cabecera);
        $v = function (array $c, $campo) use ($ix) { return (string) ($c[$ix[$campo]] ?? ''); };
        $filas = [];
        foreach (array_slice($matriz, $h + 1) as $c) {
            if (!preg_match('/^RQEC\d{7}$/', trim($v($c, 'codigo')))) continue; // línea en blanco o sin código
            $filas[] = ['codigo' => trim($v($c, 'codigo')), 'registro' => trim($v($c, 'registro')), 'solicitante' => self::limpio($v($c, 'solicitante')), 'email' => trim($v($c, 'email')),
                'direccion' => self::limpio($v($c, 'direccion')), 'cliente' => self::limpio($v($c, 'cliente')), 'descripcion' => trim(str_replace("\r", '', $v($c, 'descripcion'))),
                'herramientas' => $v($c, 'herramientas'), 'inicio' => trim($v($c, 'inicio')), 'fin' => trim($v($c, 'fin')), 'duracion' => trim($v($c, 'duracion')),
                'avance' => trim($v($c, 'avance')), 'entrega' => trim($v($c, 'entrega')), 'asignado' => $v($c, 'asignado'), 'estado' => self::limpio($v($c, 'estado')),
                'comentarios' => trim(str_replace("\r", '', $v($c, 'comentarios')))];
        }
        return $filas;
    }

    /**
     * @param string $texto  contenido del CSV
     * @param array  $opc    aplicar (bool), actualizar (bool), reemplazar (bool), cancelados ('papelera'|'omitir'), creador {id, correo, nombre}
     * @return array informe (ver las claves al final del método)
     * @throws RuntimeException con un mensaje legible si algo impide importar (no queda nada en la base)
     */
    public static function ejecutar($texto, array $opc)
    {
        $aplicar = !empty($opc['aplicar']);
        $actualizar = !empty($opc['actualizar']);
        $reemplazar = !empty($opc['reemplazar']);
        $cancelados = ($opc['cancelados'] ?? 'papelera') === 'omitir' ? 'omitir' : 'papelera';
        $creador = $opc['creador'] ?? null;
        if (!$creador || empty($creador['id'])) throw new RuntimeException('Falta el usuario que figura como creador de los RQs importados.');

        $filas = self::leer($texto);
        if (!$filas) throw new RuntimeException('No encontré filas con código RQEC… en el archivo. Sube el Excel (.xlsx) o el CSV exportado de la hoja de Smartsheet, sin modificarlo.');
        $avisos = [];
        $codigos = array_column($filas, 'codigo');
        $repetidos = array_keys(array_filter(array_count_values($codigos), function ($n) { return $n > 1; }));
        if ($repetidos) $avisos[] = 'Hay códigos repetidos en el archivo (se usa la última fila de cada uno): ' . implode(', ', $repetidos);

        $pdo = Db::pdo();
        Solicitud::asegurar(); // el CREATE TABLE confirma transacciones: va antes de abrir la del ensayo
        $pdo->beginTransaction();
        $borrados = [];
        try {
            // --- choques con RQs que ya existen
            $existentes = Db::todas('SELECT id, codigo, titulo FROM requerimientos WHERE codigo IN (' . Db::marcas($codigos) . ')', $codigos);
            $yaExiste = [];
            if ($actualizar) { foreach ($existentes as $x) $yaExiste[$x['codigo']] = (int) $x['id']; $existentes = []; }
            if ($existentes && !$reemplazar) {
                throw new RuntimeException('Ya existen ' . count($existentes) . ' RQs con códigos del archivo (' . implode(', ', array_slice(array_column($existentes, 'codigo'), 0, 8)) . (count($existentes) > 8 ? '…' : '') . '). '
                    . 'Para volver a importar una hoja ya cargada hay que actualizar en vez de crear.');
            }
            if ($existentes) {
                $ids = array_map('intval', array_column($existentes, 'id'));
                $hijas = Db::todas("SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE
                    WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 'requerimientos' AND REFERENCED_COLUMN_NAME = 'id'");
                foreach ($hijas as $h) Db::ejecutar("DELETE FROM `{$h['t']}` WHERE `{$h['c']}` IN (" . Db::marcas($ids) . ')', $ids);
                Db::ejecutar('DELETE FROM requerimientos WHERE id IN (' . Db::marcas($ids) . ')', $ids);
                $borrados = array_column($existentes, 'codigo');
            }

            // --- catálogo de estados y herramientas
            $estado = [];
            foreach (Db::todas('SELECT id, codigo FROM estados') as $e) $estado[$e['codigo']] = (int) $e['id'];
            foreach (['PENDIENTE', 'ASIGNADO', 'EN_DESARROLLO', 'CALIDAD', 'TERMINADO'] as $k) if (!isset($estado[$k])) throw new RuntimeException("Falta el estado $k: ejecuta antes las migraciones V10 a V12.");
            $herr = [];
            foreach (Db::todas('SELECT id, nombre FROM herramientas') as $h) $herr[self::norm($h['nombre'])] = (int) $h['id'];

            // --- clientes: se unifican las variantes de mayúsculas/minúsculas y se reutilizan los que ya existen
            $variantes = [];
            foreach ($filas as $fl) if ($fl['cliente'] !== '') $variantes[self::norm($fl['cliente'])][$fl['cliente']] = ($variantes[self::norm($fl['cliente'])][$fl['cliente']] ?? 0) + 1;
            $clienteId = [];
            $clientesNuevos = [];
            $existentesCli = [];
            foreach (Db::todas('SELECT id, nombre FROM clientes') as $c) $existentesCli[self::norm($c['nombre'])] = $c;
            foreach ($variantes as $n => $vs) {
                if (isset($existentesCli[$n])) { $clienteId[$n] = (int) $existentesCli[$n]['id']; continue; }
                arsort($vs);
                $elegida = null;
                foreach (array_keys($vs) as $v) {
                    $esMayus = mb_strtoupper($v) === $v;
                    if (!$esMayus && preg_match('/\p{Ll}\p{Lu}/u', $v)) { $elegida = $v; break; } // mezcla con intención (PayJoy): se respeta
                }
                if ($elegida === null) $elegida = mb_convert_case(array_keys($vs)[0], MB_CASE_TITLE);
                $clienteId[$n] = Db::insertar('INSERT INTO clientes (nombre) VALUES (?)', [mb_substr($elegida, 0, 120)]);
                $clientesNuevos[] = $elegida . ' (' . implode(' / ', array_keys($vs)) . ')';
            }

            // --- personas
            $alias = ['psalazar@empresa.com' => 'pedrosalazar', 'dramirez@empresa.com' => 'diegoramirez', 'lsanchez@empresa.com' => 'laurasanchez'];
            $porClave = [];
            foreach (Db::todas('SELECT id, correo, nombre FROM usuarios') as $u) {
                foreach ([$u['correo'], $u['nombre']] as $t) { $porClave[self::norm($t)] = (int) $u['id']; $porClave['~' . self::compacto($t)] = (int) $u['id']; } // «~» = comparación sin espacios
            }
            $mapa = []; $creados = [];
            $resolver = function ($token) use (&$porClave, &$mapa, &$creados, $alias) {
                $token = self::limpio($token);
                if ($token === '') return null;
                $k = self::norm($token);
                if (isset($mapa[$k])) return $mapa[$k];
                $id = $porClave[$k] ?? null;
                if ($id === null && isset($alias[$k])) $id = $porClave[self::norm($alias[$k])] ?? $porClave['~' . self::compacto($alias[$k])] ?? null;
                if ($id === null) $id = $porClave['~' . self::compacto(explode('@', $token)[0])] ?? null; // «Pedro  Salazar» = el usuario «pedro salazar»
                if ($id === null) { // ¿ya existe con el usuario que saldría de este texto (la parte antes de la @, o el nombre sin espacios)?
                    $esCorreo = strpos($token, '@') !== false;
                    $loginProbable = $esCorreo ? mb_strtolower(explode('@', $token)[0]) : preg_replace('/[^a-z0-9]/', '', $k);
                    $id = $porClave[self::norm($loginProbable)] ?? $porClave['~' . self::compacto($loginProbable)] ?? null;
                }
                if ($id === null) { // no existe: se crea DESACTIVADO (sirve para el historial, no puede entrar)
                    $login = $loginProbable;
                    $nombre = $esCorreo ? mb_convert_case(preg_replace('/[._-]+/', ' ', explode('@', $token)[0]), MB_CASE_TITLE) : mb_convert_case($token, MB_CASE_TITLE);
                    $id = Db::insertar('INSERT INTO usuarios (correo, nombre, activo) VALUES (?, ?, 0)', [$login, $nombre]);
                    Db::ejecutar("INSERT INTO usuario_roles (usuario_id, rol_id) SELECT ?, id FROM roles WHERE codigo = 'DESARROLLADOR'", [$id]);
                    $porClave[self::norm($login)] = $id; $porClave[self::norm($nombre)] = $id; $porClave['~' . self::compacto($login)] = $id; $porClave['~' . self::compacto($nombre)] = $id;
                    $creados[] = "$nombre (usuario: $login) ← «{$token}»";
                }
                return $mapa[$k] = $id;
            };

            // «Solicitado por» = quien pidió el RQ = su creador. Se reconoce por correo o nombre; si no existe se crea DESACTIVADO (rol Analista).
            $solicitantesCreados = [];
            $resolverSolicitante = function ($nombre, $correo) use (&$porClave, &$solicitantesCreados, $alias) {
                $nombre = self::limpio($nombre); $correo = mb_strtolower(trim($correo));
                if ($nombre === '' && $correo === '') return null;
                $local = $correo !== '' ? explode('@', $correo)[0] : '';
                $claves = array_filter([$correo !== '' ? self::norm($correo) : '', $nombre !== '' ? self::norm($nombre) : '']);
                foreach ($claves as $k) if (isset($porClave[$k])) return $porClave[$k];
                foreach ($claves as $k) if (isset($alias[$k])) { $x = $porClave[self::norm($alias[$k])] ?? $porClave['~' . self::compacto($alias[$k])] ?? null; if ($x !== null) return $x; }
                foreach ([$local, $nombre] as $t) if ($t !== '' && isset($porClave['~' . self::compacto($t)])) return $porClave['~' . self::compacto($t)];
                $login = $local !== '' ? $local : preg_replace('/[^a-z0-9]/', '', self::norm($nombre));
                if ($login === '') return null;
                $mostrar = $nombre !== '' ? $nombre : mb_convert_case(preg_replace('/[._-]+/', ' ', $local), MB_CASE_TITLE);
                $id = Db::insertar('INSERT INTO usuarios (correo, nombre, activo) VALUES (?, ?, 0)', [$login, $mostrar]);
                Db::ejecutar("INSERT INTO usuario_roles (usuario_id, rol_id) SELECT ?, id FROM roles WHERE codigo = 'ANALISTA'", [$id]);
                foreach ([$login, $mostrar, $correo] as $t) if ($t !== '') { $porClave[self::norm($t)] = $id; $porClave['~' . self::compacto($t)] = $id; }
                $solicitantesCreados[] = $mostrar . ' (usuario: ' . $login . ($correo !== '' ? ', ' . $correo : '') . ')';
                return $id;
            };

            // --- filas
            $actualizados = 0; $sinCambios = []; $detalleCambios = []; $cierresAdmin = []; $cambiosDetalle = []; $nuevosDetalle = [];
            // nombres legibles para el informe («Terminado», «Pedro Salazar»…), con caché; lo que se acaba de crear se consulta en el momento
            $cacheNombres = [];
            $nombreDe = function ($tabla, $id) use (&$cacheNombres) {
                if ($id === null || $id === '') return '—';
                if (!isset($cacheNombres[$tabla][(int) $id])) $cacheNombres[$tabla][(int) $id] = (string) Db::valor("SELECT nombre FROM $tabla WHERE id = ?", [(int) $id]);
                return $cacheNombres[$tabla][(int) $id] ?: '—';
            };
            $nombres = function ($tabla, array $ids) use ($nombreDe) { return $ids ? implode(', ', array_map(function ($i) use ($tabla, $nombreDe) { return $nombreDe($tabla, $i); }, $ids)) : '—'; };
            $diaEc = function ($f) { return $f ? date('d/m/Y', strtotime($f)) : '—'; };
            $cierreEc = function ($f) { return $f ? gmdate('d/m/Y H:i', strtotime(substr((string) $f, 0, 19) . ' UTC') - 5 * 3600) : '—'; };
            $porEstado = []; $maxNumero = 0; $importados = 0; $omitidos = 0; $papelera = 0; $comentarios = 0;
            $vistos = [];
            foreach (array_reverse($filas) as $fl) { // si un código se repite, vale la última fila
                if (isset($vistos[$fl['codigo']])) continue;
                $vistos[$fl['codigo']] = $fl;
            }
            foreach (array_reverse(array_values($vistos)) as $fl) {
                $cod = $fl['codigo'];
                $est = self::norm($fl['estado']);
                $cancelado = ($est === 'cancelado');
                if ($cancelado && $cancelados === 'omitir') { $omitidos++; continue; }

                $descripcion = $fl['descripcion'] !== '' ? $fl['descripcion'] : '(sin descripción)';
                $lineas = array_values(array_filter(array_map([self::class, 'limpio'], preg_split('/\n+/', preg_replace('/\t+/', ' ', $descripcion))), function ($l) { return $l !== ''; }));
                $titulo = $lineas[0] ?? $descripcion;
                for ($i = 1; $i < count($lineas) && (mb_substr($titulo, -1) === ':' || mb_strlen($titulo) < 12) && mb_strlen($titulo) < 80; $i++) $titulo .= ' ' . $lineas[$i]; // «Cambios del cliente:» solo no dice nada
                if (mb_strlen($titulo) > 110) { $corte = mb_substr($titulo, 0, 110); $sp = mb_strrpos($corte, ' '); $titulo = rtrim(mb_substr($corte, 0, $sp > 60 ? $sp : 110), " ,;:.-") . '…'; }
                $titulo = ltrim($titulo, '*•-· ');

                $inicio = self::fechaSolo($fl['inicio']); $fin = self::fechaSolo($fl['fin']);
                if ($inicio !== null && $fin === null) { $fin = $inicio; $avisos[] = "$cod: tenía inicio pero no fin; se usó el inicio como fin."; }
                if ($inicio === null && $fin !== null) { $inicio = $fin; $avisos[] = "$cod: tenía fin pero no inicio; se usó el fin como inicio."; }
                if ($inicio !== null && $fin < $inicio) { $avisos[] = "$cod: el fin ($fin) era anterior al inicio ($inicio); se intercambiaron."; [$inicio, $fin] = [$fin, $inicio]; }

                $responsables = [];
                foreach (preg_split('/[,\n]+/', $fl['asignado']) as $t) { $rid = $resolver($t); if ($rid !== null) $responsables[$rid] = true; }
                $responsables = array_keys($responsables);

                // estado en la plataforma
                $nota = null;
                if ($cancelado) { $codEstado = 'PENDIENTE'; $responsables = []; $inicio = $fin = null; }
                else {
                    switch ($est) {
                        case 'terminado': $codEstado = 'TERMINADO'; break;
                        case 'calidad': $codEstado = 'CALIDAD'; break;
                        case 'proceso': $codEstado = 'EN_DESARROLLO'; break;
                        case 'pausa': $codEstado = 'EN_DESARROLLO'; $nota = 'Estaba EN PAUSA en Smartsheet.'; break;
                        default: $codEstado = 'PENDIENTE';
                    }
                    if (in_array($codEstado, ['EN_DESARROLLO', 'CALIDAD'], true) && (!$responsables || $inicio === null)) {
                        $avisos[] = "$cod: «{$fl['estado']}» sin responsable o sin fechas; se importa como Pendiente.";
                        $nota = 'En Smartsheet estaba en «' . $fl['estado'] . '» pero sin responsable o sin fechas, así que aquí queda Pendiente hasta que el coordinador lo asigne.';
                        $codEstado = 'PENDIENTE';
                    }
                    if ($codEstado === 'PENDIENTE') {
                        if ($responsables && $inicio !== null && $fin !== null) $codEstado = 'ASIGNADO';
                        elseif ($responsables) { $nota = 'Responsable sugerido en Smartsheet: ' . implode(', ', array_map([self::class, 'limpio'], preg_split('/[,\n]+/', $fl['asignado']))) . ' (aún sin fechas, no se asignó).'; $responsables = []; }
                    }
                }
                // un Pendiente no lleva fechas (las fija el coordinador al asignar)
                if ($codEstado === 'PENDIENTE') { $inicio = $fin = null; }

                $creado = self::utcDesdeEcuador($fl['registro']) ?: gmdate('Y-m-d H:i:s');
                $terminadoEn = null;
                if ($codEstado === 'TERMINADO') {
                    $e = self::fechaSolo($fl['entrega']);
                    // la entrega puede traer hora (Excel de Smartsheet) o solo el día (CSV): sin hora se toma el mediodía
                    $terminadoEn = $e ? self::utcDesdeEcuador(preg_match('/\d:\d\d/', $fl['entrega']) ? $fl['entrega'] : $fl['entrega'] . ' 12:00 PM') : ($fin ? $fin . ' 17:00:00' : $creado);
                    if ($terminadoEn < $creado) $terminadoEn = $creado;
                }
                // Un Terminado sin responsable ni fechas es un cierre administrativo (se limpió la hoja): no se inventa una fecha de entrega, para no
                // distorsionar «tiempo de entrega» ni «terminados del mes» en Indicadores.
                if ($codEstado === 'TERMINADO' && !$responsables && $inicio === null) { $terminadoEn = null; $cierresAdmin[] = $cod; $nota = trim(($nota ? $nota . ' ' : '') . 'Cierre administrativo: figuraba Terminado en Smartsheet sin responsable ni fechas.'); }
                $cliente = $fl['cliente'] !== '' ? ($clienteId[self::norm($fl['cliente'])] ?? null) : null;
                $eliminado = $cancelado ? gmdate('Y-m-d H:i:s') : null;

                $hNuevo = [];
                foreach (preg_split('/\n+/', $fl['herramientas']) as $h) {
                    $hid = $herr[self::norm($h)] ?? null;
                    if ($hid !== null) $hNuevo[$hid] = $hid;
                    elseif (self::limpio($h) !== '') $avisos[] = "$cod: herramienta desconocida «" . self::limpio($h) . '» (no se asignó).';
                }
                $hNuevo = array_values($hNuevo); sort($hNuevo);

                $com = $fl['comentarios'];
                $esAuto = $com !== '' && stripos($com, 'Cargado desde antigua hoja') === 0 && stripos($com, 'no hay adjuntos') !== false && mb_strlen($com) < 80;
                $textoCom = ($com !== '' && !$esAuto) ? '[Smartsheet] ' . $com : null;
                $claveEstado = $cancelado ? 'CANCELADO (papelera)' : $codEstado;

                if ($actualizar && isset($yaExiste[$cod])) {
                    $id = $yaExiste[$cod];
                    $prev = Db::una('SELECT estado_actual_id, eliminado_en, fecha_inicio, fecha_fin, terminado_en, cliente_id, creado_por FROM requerimientos WHERE id = ?', [$id]);
                    $solId = $resolverSolicitante($fl['solicitante'], $fl['email']);
                    $solPrev = Solicitud::de([$id])[$id] ?? ['direccion' => null, 'correo' => null];
                    $respPrev = array_map('intval', array_column(Db::todas('SELECT usuario_id FROM rq_responsables WHERE rq_id = ?', [$id]), 'usuario_id')); sort($respPrev);
                    $respNuevo = array_map('intval', $responsables); sort($respNuevo);
                    $hPrev = array_map('intval', array_column(Db::todas('SELECT herramienta_id FROM rq_herramientas WHERE rq_id = ?', [$id]), 'herramienta_id')); sort($hPrev);
                    $elimNuevo = $cancelado ? ($prev['eliminado_en'] ?: gmdate('Y-m-d H:i:s')) : null;
                    $cambios = [];
                    if ((int) $prev['estado_actual_id'] !== $estado[$codEstado]) $cambios[] = 'estado';
                    if ($prev['fecha_inicio'] !== $inicio || $prev['fecha_fin'] !== $fin) $cambios[] = 'fechas';
                    if ((int) $prev['cliente_id'] !== (int) $cliente) $cambios[] = 'cliente';
                    if ($respPrev !== $respNuevo) $cambios[] = 'responsables';
                    if ($hPrev !== $hNuevo) $cambios[] = 'herramientas';
                    if (($prev['eliminado_en'] === null) !== ($elimNuevo === null)) $cambios[] = $cancelado ? 'a la papelera' : 'fuera de la papelera';
                    if (substr((string) $prev['terminado_en'], 0, 19) !== substr((string) $terminadoEn, 0, 19)) $cambios[] = 'cierre';
                    if ($solId !== null && (int) $prev['creado_por'] !== $solId) $cambios[] = 'creado por';
                    if ($fl['direccion'] !== '' && (string) $solPrev['direccion'] !== $fl['direccion']) $cambios[] = 'dirección';
                    if ($cambios) {
                        Db::ejecutar('UPDATE requerimientos SET cliente_id = ?, fecha_inicio = ?, fecha_fin = ?, estado_actual_id = ?, terminado_en = ?, eliminado_en = ?, creado_por = ?, version = version + 1, actualizado_en = NOW(6) WHERE id = ?',
                            [$cliente, $inicio, $fin, $estado[$codEstado], $terminadoEn, $elimNuevo, $solId ?? $prev['creado_por'], $id]);
                        Solicitud::guardar($id, $fl['direccion'], $fl['email']);
                        if ($respPrev !== $respNuevo) {
                            Db::ejecutar('DELETE FROM rq_responsables WHERE rq_id = ?', [$id]);
                            foreach ($responsables as $rid) Db::ejecutar('INSERT INTO rq_responsables (rq_id, usuario_id) VALUES (?, ?)', [$id, $rid]);
                        }
                        if ($hPrev !== $hNuevo) {
                            Db::ejecutar('DELETE FROM rq_herramientas WHERE rq_id = ?', [$id]);
                            foreach ($hNuevo as $hid) Db::ejecutar('INSERT INTO rq_herramientas (rq_id, herramienta_id) VALUES (?, ?)', [$id, $hid]);
                        }
                        if ((int) $prev['estado_actual_id'] !== $estado[$codEstado]) {
                            Db::ejecutar('INSERT INTO rq_historial_estados (rq_id, estado_anterior_id, estado_nuevo_id, usuario_id, comentario) VALUES (?, ?, ?, ?, ?)',
                                [$id, (int) $prev['estado_actual_id'], $estado[$codEstado], $creador['id'], 'Actualizado desde Smartsheet (estado allí: ' . ($fl['estado'] ?: '—') . ')']);
                        }
                        $actualizados++;
                        $detalleCambios[] = "$cod: " . implode(', ', $cambios);
                        $estr = [];
                        foreach ($cambios as $cmb) {
                            if ($cmb === 'estado') $estr[] = ['campo' => 'estado', 'antes' => $nombreDe('estados', $prev['estado_actual_id']), 'despues' => $nombreDe('estados', $estado[$codEstado])];
                            elseif ($cmb === 'fechas') $estr[] = ['campo' => 'fechas', 'antes' => $diaEc($prev['fecha_inicio']) . ' → ' . $diaEc($prev['fecha_fin']), 'despues' => $diaEc($inicio) . ' → ' . $diaEc($fin)];
                            elseif ($cmb === 'cliente') $estr[] = ['campo' => 'cliente', 'antes' => $nombreDe('clientes', $prev['cliente_id']), 'despues' => $nombreDe('clientes', $cliente)];
                            elseif ($cmb === 'responsables') $estr[] = ['campo' => 'responsables', 'antes' => $nombres('usuarios', $respPrev), 'despues' => $nombres('usuarios', $respNuevo)];
                            elseif ($cmb === 'herramientas') $estr[] = ['campo' => 'herramientas', 'antes' => $nombres('herramientas', $hPrev), 'despues' => $nombres('herramientas', $hNuevo)];
                            elseif ($cmb === 'cierre') $estr[] = ['campo' => 'cierre real', 'antes' => $cierreEc($prev['terminado_en']), 'despues' => $cierreEc($terminadoEn)];
                            elseif ($cmb === 'creado por') $estr[] = ['campo' => 'creado por', 'antes' => $nombreDe('usuarios', $prev['creado_por']), 'despues' => $nombreDe('usuarios', $solId)];
                            elseif ($cmb === 'dirección') $estr[] = ['campo' => 'dirección', 'antes' => (string) $solPrev['direccion'] ?: '—', 'despues' => $fl['direccion']];
                            else $estr[] = ['campo' => $cmb, 'antes' => '', 'despues' => ''];
                        }
                        $cambiosDetalle[] = ['codigo' => $cod, 'id' => $id, 'cambios' => $estr];                    } else {
                        $sinCambios[] = $cod;
                    }
                    if ($textoCom !== null && !Db::una('SELECT 1 FROM rq_comentarios WHERE rq_id = ? AND texto = ? LIMIT 1', [$id, $textoCom])) {
                        Db::ejecutar('INSERT INTO rq_comentarios (rq_id, usuario_id, texto) VALUES (?, ?, ?)', [$id, $creador['id'], $textoCom]);
                        $comentarios++;
                    }
                    $maxNumero = max($maxNumero, (int) substr($cod, 4));
                    if ($cancelado) $papelera++;
                    $porEstado[$claveEstado] = ($porEstado[$claveEstado] ?? 0) + 1;
                    continue;
                }

                $solId = $resolverSolicitante($fl['solicitante'], $fl['email']);
                $id = Db::insertar('INSERT INTO requerimientos (codigo, titulo, cliente_id, fecha_inicio, fecha_fin, estado_actual_id, creado_por, version, eliminado_en, creado_en, actualizado_en, terminado_en)
                                    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)',
                    [$cod, $titulo, $cliente, $inicio, $fin, $estado[$codEstado], $solId ?? $creador['id'], $eliminado, $creado, $terminadoEn ?: $creado, $terminadoEn]);
                Solicitud::guardar($id, $fl['direccion'], $fl['email']);
                $maxNumero = max($maxNumero, (int) substr($cod, 4));
                foreach ($hNuevo as $hid) Db::ejecutar('INSERT IGNORE INTO rq_herramientas (rq_id, herramienta_id) VALUES (?, ?)', [$id, $hid]);
                foreach ($responsables as $rid) Db::ejecutar('INSERT INTO rq_responsables (rq_id, usuario_id) VALUES (?, ?)', [$id, $rid]);

                // especificación: quién lo pidió + la descripción completa + datos de la hoja
                $p = function ($partes) { return ['type' => 'paragraph', 'content' => $partes]; };
                $t = function ($txt, $negrita = false) { $n = ['type' => 'text', 'text' => $txt]; if ($negrita) $n['marks'] = [['type' => 'bold']]; return $n; };
                $doc = ['type' => 'doc', 'content' => []];
                $cabeza = [];
                if ($fl['solicitante'] !== '') { $cabeza[] = $t('Solicitado por: ', true); $cabeza[] = $t($fl['solicitante'] . ($fl['email'] !== '' ? ' (' . mb_strtolower($fl['email']) . ')' : '')); }
                if ($fl['direccion'] !== '') { if ($cabeza) $cabeza[] = $t(' · '); $cabeza[] = $t('Dirección: ', true); $cabeza[] = $t($fl['direccion']); }
                if ($cabeza) $doc['content'][] = $p($cabeza);
                $doc['content'][] = $p([$t('Descripción de la solicitud', true)]);
                foreach ($lineas as $l) $doc['content'][] = $p([$t($l)]);
                $datos = [];
                if (self::fechaSolo($fl['entrega'])) $datos[] = 'Entrega al cliente: ' . self::fechaSolo($fl['entrega']);
                if ($fl['duracion'] !== '') $datos[] = 'Duración: ' . $fl['duracion'];
                if ($fl['avance'] !== '') $datos[] = 'Avance: ' . $fl['avance'];
                if ($nota) $datos[] = $nota;
                $datos[] = 'Importado de Smartsheet (estado allí: ' . ($fl['estado'] ?: '—') . ').';
                $doc['content'][] = $p([$t(implode(' · ', $datos))]);
                $json = json_encode($doc, JSON_UNESCAPED_UNICODE);
                Db::ejecutar('INSERT INTO rq_contenidos (rq_id, contenido, resumen_texto, actualizado_por, version, creado_en, actualizado_en) VALUES (?, ?, ?, ?, 0, ?, ?)',
                    [$id, $json, TextoPlano::extracto(json_decode($json), 300), $creador['id'], $creado, $creado]);

                // historial de estados
                Db::ejecutar('INSERT INTO rq_historial_estados (rq_id, estado_anterior_id, estado_nuevo_id, usuario_id, comentario, creado_en) VALUES (?, NULL, ?, ?, ?, ?)',
                    [$id, $estado['PENDIENTE'], $creador['id'], 'Registrado (cargado desde Smartsheet)', $creado]);
                if ($codEstado !== 'PENDIENTE') {
                    Db::ejecutar('INSERT INTO rq_historial_estados (rq_id, estado_anterior_id, estado_nuevo_id, usuario_id, comentario, creado_en) VALUES (?, ?, ?, ?, ?, ?)',
                        [$id, $estado['PENDIENTE'], $estado[$codEstado], $creador['id'], 'Estado en Smartsheet: ' . ($fl['estado'] ?: '—'), $terminadoEn ?: $creado]);
                }
                if ($textoCom !== null) {
                    Db::ejecutar('INSERT INTO rq_comentarios (rq_id, usuario_id, texto, creado_en) VALUES (?, ?, ?, ?)', [$id, $creador['id'], $textoCom, $creado]);
                    $comentarios++;
                }
                if ($cancelado) $papelera++;
                $importados++;
                $nuevosDetalle[] = ['codigo' => $cod, 'titulo' => $titulo, 'estado' => $cancelado ? 'Papelera (cancelado)' : $nombreDe('estados', $estado[$codEstado])];
                $porEstado[$claveEstado] = ($porEstado[$claveEstado] ?? 0) + 1;
            }

            // --- el contador de códigos de la plataforma sigue desde el más alto
            $c = (int) Db::valor("SELECT valor FROM contadores WHERE nombre = 'RQ'");
            if ($maxNumero > $c) Db::ejecutar("UPDATE contadores SET valor = ? WHERE nombre = 'RQ'", [$maxNumero]);

            $viejos = [];
            foreach ($vistos as $fl) {
                if (self::norm($fl['estado']) === 'pendiente' && trim($fl['asignado']) === '' && (self::utcDesdeEcuador($fl['registro']) ?: '9') < gmdate('Y-m-d', strtotime('-90 days'))) $viejos[] = $fl['codigo'];
            }

            $informe = [
                'aplicado' => $aplicar, 'filas' => count($vistos), 'borrados' => $borrados,
                'nuevos' => $importados, 'actualizados' => $actualizados, 'sinCambios' => count($sinCambios), 'detalleCambios' => $detalleCambios, 'cambios' => $cambiosDetalle, 'nuevosDetalle' => $nuevosDetalle,
                'omitidos' => $omitidos, 'papelera' => $papelera, 'comentarios' => $comentarios,
                'porEstado' => $porEstado, 'contador' => max($c, $maxNumero),
                'clientesNuevos' => $clientesNuevos, 'personasCreadas' => $creados, 'solicitantesCreados' => $solicitantesCreados, 'personasReconocidas' => count($mapa),
                'cierresAdministrativos' => count($cierresAdmin), 'pendientesViejos' => $viejos, 'avisos' => $avisos,
            ];
            if ($aplicar) $pdo->commit(); else $pdo->rollBack();
            return $informe;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    }
}
