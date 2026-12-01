<?php

/** Extrae el texto plano de un documento Tiptap/ProseMirror (objeto decodificado de JSON) para usarlo como extracto. */
class TextoPlano
{
    public static function extracto($documento, $maxCaracteres)
    {
        if (!is_object($documento) && !is_array($documento)) return null;
        $sb = '';
        self::recorrer($documento, $sb, $maxCaracteres + 1);
        $texto = trim(preg_replace('/\s+/u', ' ', $sb));
        if ($texto === '') return null;
        return mb_strlen($texto) > $maxCaracteres ? trim(mb_substr($texto, 0, $maxCaracteres - 1)) . '…' : $texto;
    }

    private static function recorrer($nodo, &$sb, $limite)
    {
        if (mb_strlen($sb) >= $limite) return;
        if (!is_object($nodo)) return;
        if (isset($nodo->text) && is_string($nodo->text)) $sb .= $nodo->text;
        if (isset($nodo->content) && is_array($nodo->content)) {
            foreach ($nodo->content as $hijo) {
                self::recorrer($hijo, $sb, $limite);
                if (is_object($hijo) && (($hijo->type ?? null) !== 'text')) $sb .= ' ';
            }
        }
    }
}
