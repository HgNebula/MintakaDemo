<?php

/**
 * Valida el id_token de Microsoft Entra ID: firma RS256 por JWKS, emisor del tenant, audiencia = client id y vigencia.
 * Si AZURE_TENANT_ID / AZURE_CLIENT_ID no están definidos, el login Microsoft queda deshabilitado.
 */
class Microsoft
{
    /** Solo para pruebas: JWKS inyectado ({"keys":[...]}) en lugar de descargarlo. */
    public static $jwksPrueba = null;

    public static function habilitado()
    {
        return (string) Config::get('AZURE_TENANT_ID', '') !== '' && (string) Config::get('AZURE_CLIENT_ID', '') !== '';
    }

    /** @return array {oid, correo, nombre} */
    public static function validar($idToken)
    {
        if (!self::habilitado()) {
            throw new NegocioException(503, 'MICROSOFT_NO_CONFIGURADO', 'El login con Microsoft aún no está configurado en este entorno');
        }
        $invalido = function () { return new NegocioException(401, 'TOKEN_INVALIDO', 'Token de Microsoft inválido'); };

        $partes = explode('.', (string) $idToken);
        if (count($partes) !== 3) throw $invalido();
        $cab = json_decode((string) Jwt::b64Decodificar($partes[0]), true);
        $pay = json_decode((string) Jwt::b64Decodificar($partes[1]), true);
        $firma = Jwt::b64Decodificar($partes[2]);
        if (!is_array($cab) || !is_array($pay) || $firma === false) throw $invalido();
        if (($cab['alg'] ?? '') !== 'RS256' || empty($cab['kid'])) throw $invalido(); // solo RS256, nunca "none"

        $clave = self::buscarClave($cab['kid']);
        if ($clave === null) throw $invalido();
        $pem = self::pem($clave['n'] ?? '', $clave['e'] ?? '');
        if ($pem === null || openssl_verify($partes[0] . '.' . $partes[1], $firma, $pem, OPENSSL_ALGO_SHA256) !== 1) throw $invalido();

        $tenant = (string) Config::get('AZURE_TENANT_ID');
        $cliente = (string) Config::get('AZURE_CLIENT_ID');
        $ahora = time();
        if (($pay['iss'] ?? '') !== "https://login.microsoftonline.com/$tenant/v2.0") throw $invalido();
        $aud = $pay['aud'] ?? null;
        if (!($aud === $cliente || (is_array($aud) && in_array($cliente, $aud, true)))) throw $invalido();
        if (!isset($pay['exp']) || $pay['exp'] < $ahora - 60) throw $invalido();
        if (isset($pay['nbf']) && $pay['nbf'] > $ahora + 60) throw $invalido();

        $correo = null;
        foreach (['preferred_username', 'email', 'upn'] as $c) {
            if (!empty($pay[$c])) { $correo = $pay[$c]; break; }
        }
        if ($correo === null) throw new NegocioException(401, 'TOKEN_INVALIDO', 'El token no incluye correo');
        return [
            'oid' => $pay['oid'] ?? null,
            'correo' => mb_strtolower($correo),
            'nombre' => !empty($pay['name']) ? $pay['name'] : $correo,
        ];
    }

    private static function buscarClave($kid)
    {
        foreach ([false, true] as $forzar) { // si la clave no está, se vuelve a descargar una vez (rotación de claves)
            $jwks = self::jwks($forzar);
            foreach ($jwks['keys'] ?? [] as $k) {
                if (($k['kid'] ?? null) === $kid && ($k['kty'] ?? '') === 'RSA') return $k;
            }
            if (self::$jwksPrueba !== null) break;
        }
        return null;
    }

    private static function jwks($forzar)
    {
        if (self::$jwksPrueba !== null) return self::$jwksPrueba;
        $tenant = (string) Config::get('AZURE_TENANT_ID');
        $cache = sys_get_temp_dir() . '/mintaka_jwks_' . md5($tenant) . '.json';
        if (!$forzar && is_file($cache) && filemtime($cache) > time() - 3600) {
            $d = json_decode((string) file_get_contents($cache), true);
            if (is_array($d)) return $d;
        }
        $url = "https://login.microsoftonline.com/$tenant/discovery/v2.0/keys";
        $cuerpo = null;
        if (function_exists('curl_init')) {
            $ch = curl_init($url);
            curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_SSL_VERIFYPEER => true]);
            $cuerpo = curl_exec($ch);
            curl_close($ch);
        } else {
            $cuerpo = @file_get_contents($url);
        }
        $d = json_decode((string) $cuerpo, true);
        if (!is_array($d) || empty($d['keys'])) {
            throw new NegocioException(503, 'MICROSOFT_NO_DISPONIBLE', 'No se pudo contactar con Microsoft para validar la sesión');
        }
        @file_put_contents($cache, json_encode($d));
        return $d;
    }

    /** Clave pública RSA (n, e en base64url) → PEM, codificando la estructura ASN.1 a mano. */
    public static function pem($n, $e)
    {
        $nb = Jwt::b64Decodificar($n);
        $eb = Jwt::b64Decodificar($e);
        if ($nb === false || $eb === false || $nb === '' || $eb === '') return null;
        $entero = function ($b) {
            if (ord($b[0]) > 0x7f) $b = "\x00" . $b;
            return "\x02" . self::longitud(strlen($b)) . $b;
        };
        $rsa = "\x30" . self::longitud(strlen($entero($nb) . $entero($eb))) . $entero($nb) . $entero($eb);
        $algoritmo = "\x30\x0d\x06\x09\x2a\x86\x48\x86\xf7\x0d\x01\x01\x01\x05\x00";
        $bits = "\x03" . self::longitud(strlen($rsa) + 1) . "\x00" . $rsa;
        $der = "\x30" . self::longitud(strlen($algoritmo . $bits)) . $algoritmo . $bits;
        return "-----BEGIN PUBLIC KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END PUBLIC KEY-----\n";
    }

    private static function longitud($n)
    {
        if ($n < 128) return chr($n);
        $b = ltrim(pack('N', $n), "\x00");
        return chr(0x80 | strlen($b)) . $b;
    }
}
