package com.gestorrq.adjunto;

import com.azure.core.util.BinaryData;
import com.azure.storage.blob.BlobContainerClient;
import com.azure.storage.blob.BlobServiceClientBuilder;
import com.azure.storage.blob.models.BlobStorageException;
import com.gestorrq.config.AppProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.UUID;

/**
 * Guarda los archivos en un contenedor PRIVADO de Azure Blob Storage, ordenados por cuenta y RQ:
 * {@code <contenedor>/<cliente>/<RQ>/<id>-<nombre>}. Las imágenes del editor van a {@code imagenes/<uuid>}.
 * La clave guardada en la BD es la ruta del blob (máx. 120 caracteres: por eso los tramos se recortan).
 */
@Component
@ConditionalOnProperty(name = "app.storage.tipo", havingValue = "azure-blob")
public class AlmacenamientoAzureBlob implements AlmacenamientoArchivos {

    private static final int MAX_TRAMO = 30;
    private static final int MAX_NOMBRE = 50;

    private final BlobContainerClient contenedor;

    public AlmacenamientoAzureBlob(AppProperties props) {
        String cadena = props.storage().azureConnectionString();
        if (cadena == null || cadena.isBlank()) {
            throw new IllegalStateException("app.storage.tipo=azure-blob requiere AZURE_STORAGE_CONNECTION_STRING");
        }
        this.contenedor = new BlobServiceClientBuilder().connectionString(cadena).buildClient()
            .getBlobContainerClient(props.storage().azureContenedor());
        this.contenedor.createIfNotExists(); // privado por defecto
    }

    @Override
    public String guardar(InputStream contenido, String carpeta, String nombre) throws IOException {
        String id = UUID.randomUUID().toString();
        String clave;
        if (carpeta == null || carpeta.isBlank()) {
            clave = id; // imágenes del editor: se sirven por UUID, ver rutaBlob
        } else {
            String prefijo = limpiarRuta(carpeta) + "/" + id.substring(0, 8) + "-";
            // La clave cabe en una columna de 120 caracteres: el nombre se recorta (conservando la extensión) hasta que quepa.
            clave = prefijo + limpiarNombre(nombre, Math.min(MAX_NOMBRE, 120 - prefijo.length()));
        }
        contenedor.getBlobClient(rutaBlob(clave)).upload(BinaryData.fromBytes(contenido.readAllBytes()), true);
        return clave;
    }

    @Override
    public Resource cargar(String clave) throws IOException {
        try {
            return new ByteArrayResource(contenedor.getBlobClient(rutaBlob(clave)).downloadContent().toBytes());
        } catch (BlobStorageException e) {
            throw new IOException("Archivo no encontrado en el almacenamiento", e);
        }
    }

    @Override
    public void eliminar(String clave) throws IOException {
        try {
            contenedor.getBlobClient(rutaBlob(clave)).deleteIfExists();
        } catch (BlobStorageException e) {
            throw new IOException("No se pudo eliminar el archivo del almacenamiento", e);
        }
    }

    /** Una clave sin "/" es una imagen suelta (UUID): vive en la carpeta imagenes/. */
    private static String rutaBlob(String clave) {
        return clave.contains("/") ? clave : "imagenes/" + clave;
    }

    private static String limpiarRuta(String carpeta) {
        StringBuilder sb = new StringBuilder();
        for (String tramo : carpeta.split("/")) {
            String t = simplificar(tramo);
            if (t.isEmpty()) continue;
            if (sb.length() > 0) sb.append('/');
            sb.append(t.length() > MAX_TRAMO ? t.substring(0, MAX_TRAMO) : t);
        }
        return sb.length() == 0 ? "sin-clasificar" : sb.toString();
    }

    /** Conserva la extensión al recortar. */
    private static String limpiarNombre(String nombre, int max) {
        String n = simplificar(nombre == null ? "archivo" : nombre);
        if (n.isEmpty()) n = "archivo";
        if (n.length() <= max) return n;
        int punto = n.lastIndexOf('.');
        String ext = punto > 0 && n.length() - punto <= 8 ? n.substring(punto) : "";
        return n.substring(0, Math.max(1, max - ext.length())) + ext;
    }

    /** Sin tildes ni caracteres raros: solo letras, números, punto, guion y guion bajo. */
    private static String simplificar(String texto) {
        String sinTildes = Normalizer.normalize(texto.trim(), Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
        return sinTildes.replaceAll("[^A-Za-z0-9._-]+", "-").replaceAll("^-+|-+$", "");
    }
}
