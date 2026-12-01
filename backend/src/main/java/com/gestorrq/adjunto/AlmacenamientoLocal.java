package com.gestorrq.adjunto;

import com.gestorrq.config.AppProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.UUID;

/** Guarda los archivos en una carpeta del servidor. Requiere respaldos de esa carpeta junto con la BD. */
@Component
@ConditionalOnProperty(name = "app.storage.tipo", havingValue = "local", matchIfMissing = true)
public class AlmacenamientoLocal implements AlmacenamientoArchivos {

    private final Path raiz;

    public AlmacenamientoLocal(AppProperties props) throws IOException {
        this.raiz = Path.of(props.storage().localRoot()).toAbsolutePath().normalize();
        Files.createDirectories(raiz);
    }

    @Override
    public String guardar(InputStream contenido, String carpeta, String nombre) throws IOException {
        String clave = UUID.randomUUID().toString();
        Files.copy(contenido, resolver(clave), StandardCopyOption.REPLACE_EXISTING);
        return clave;
    }

    @Override
    public Resource cargar(String clave) throws IOException {
        Path ruta = resolver(clave);
        if (!Files.exists(ruta)) throw new IOException("Archivo no encontrado en el almacenamiento");
        return new FileSystemResource(ruta);
    }

    @Override
    public void eliminar(String clave) throws IOException {
        Files.deleteIfExists(resolver(clave));
    }

    /** Las claves son UUID; se valida igualmente para impedir path traversal. */
    private Path resolver(String clave) {
        try {
            UUID.fromString(clave);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Clave de almacenamiento inválida");
        }
        return raiz.resolve(clave);
    }
}
