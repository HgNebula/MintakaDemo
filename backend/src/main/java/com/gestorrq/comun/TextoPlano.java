package com.gestorrq.comun;

import java.util.List;
import java.util.Map;

/** Extrae el texto plano de un documento Tiptap/ProseMirror (JSON) para usarlo como extracto. */
public final class TextoPlano {
    private TextoPlano() {}

    public static String extracto(Map<String, Object> documento, int maxCaracteres) {
        if (documento == null) return null;
        StringBuilder sb = new StringBuilder();
        recorrer(documento, sb, maxCaracteres + 1);
        String texto = sb.toString().replaceAll("\\s+", " ").trim();
        if (texto.isEmpty()) return null;
        return texto.length() > maxCaracteres ? texto.substring(0, maxCaracteres - 1).trim() + "…" : texto;
    }

    private static void recorrer(Object nodo, StringBuilder sb, int limite) {
        if (sb.length() >= limite) return;
        if (nodo instanceof Map<?, ?> mapa) {
            if (mapa.get("text") instanceof String t) sb.append(t);
            if (mapa.get("content") instanceof List<?> hijos) {
                for (Object h : hijos) {
                    recorrer(h, sb, limite);
                    if (h instanceof Map<?, ?> hm && !"text".equals(hm.get("type"))) sb.append(' ');
                }
            }
        }
    }
}
