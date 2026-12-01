package com.gestorrq.adjunto;

import org.springframework.core.io.Resource;

import java.io.IOException;
import java.io.InputStream;

/**
 * Puerto de almacenamiento de binarios. Implementaciones: disco local y Azure Blob Storage
 * (se elige con app.storage.tipo, sin tocar el resto del código).
 * La clave es un identificador opaco generado por la implementación.
 */
public interface AlmacenamientoArchivos {

    /**
     * @param carpeta ruta lógica donde ordenar el archivo (p. ej. {@code cliente/RQEC-001}); null = sin carpeta.
     *                La implementación local la ignora.
     * @param nombre  nombre original del archivo, solo para que sea legible dentro del almacenamiento.
     */
    String guardar(InputStream contenido, String carpeta, String nombre) throws IOException;

    Resource cargar(String clave) throws IOException;

    void eliminar(String clave) throws IOException;
}
