package com.gestorrq.adjunto;

import com.gestorrq.comun.NegocioException;
import com.gestorrq.config.AppProperties;
import com.gestorrq.rq.Requerimiento;
import com.gestorrq.notificacion.NotificadorRq;
import com.gestorrq.rq.Repositorios.RequerimientoRepository;
import com.gestorrq.seguridad.UsuarioActual;
import org.springframework.core.io.Resource;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Service
public class AdjuntoService {

    public record AdjuntoDto(Long id, String nombre, String tipoMime, long tamanoBytes, Instant creadoEn, Long subidoPor) {
        static AdjuntoDto de(AdjuntoRq a) {
            return new AdjuntoDto(a.getId(), a.getNombreArchivo(), a.getTipoMime(), a.getTamanoBytes(), a.getCreadoEn(), a.getSubidoPor());
        }
    }

    public record ImagenSubida(String url) {}

    public record Descarga(Resource recurso, String nombre, String tipoMime) {}

    private static final Set<String> EXTENSIONES_ADJUNTO = Set.of(
        "pdf", "doc", "docx", "xls", "xlsx", "csv", "ppt", "pptx", "txt", "md", "zip", "png", "jpg", "jpeg", "gif", "webp", "sql", "json", "xml");
    private static final Set<String> EXTENSIONES_IMAGEN = Set.of("png", "jpg", "jpeg", "gif", "webp");

    private final AdjuntoRepository adjuntos;
    private final AlmacenamientoArchivos almacenamiento;
    private final RequerimientoRepository rqs;
    private final NotificadorRq notificador;
    private final AppProperties props;

    public AdjuntoService(AdjuntoRepository adjuntos, AlmacenamientoArchivos almacenamiento, RequerimientoRepository rqs,
                          NotificadorRq notificador, AppProperties props) {
        this.props = props;
        this.adjuntos = adjuntos;
        this.almacenamiento = almacenamiento;
        this.rqs = rqs;
        this.notificador = notificador;
    }

    @Transactional(readOnly = true)
    public List<AdjuntoDto> listar(Long rqId) {
        exigirRq(rqId);
        return adjuntos.findByRqIdAndTipoAndEliminadoEnIsNullOrderByCreadoEnDesc(rqId, AdjuntoRq.Tipo.ADJUNTO)
            .stream().map(AdjuntoDto::de).toList();
    }

    @Transactional
    public AdjuntoDto subir(Long rqId, MultipartFile archivo, UsuarioActual actor) {
        AdjuntoRq a = guardar(rqId, archivo, actor, AdjuntoRq.Tipo.ADJUNTO, EXTENSIONES_ADJUNTO);
        rqs.buscarActivo(rqId).ifPresent(rq ->
            notificador.cambio(rq, "ADJUNTO", actor.nombre() + " adjuntó " + a.getNombreArchivo() + " en " + rq.getCodigo(), actor, true, List.of()));
        return AdjuntoDto.de(a);
    }

    @Transactional
    public ImagenSubida subirImagen(Long rqId, MultipartFile archivo, UsuarioActual actor) {
        AdjuntoRq a = guardar(rqId, archivo, actor, AdjuntoRq.Tipo.IMAGEN_EDITOR, EXTENSIONES_IMAGEN);
        return new ImagenSubida("/api/imagenes/" + a.getClaveAlmacenamiento());
    }

    /** Imagen que no pertenece a un RQ concreto (fondo, portada, imagen dentro de una página). */
    @Transactional
    public ImagenSubida subirImagenSuelta(MultipartFile archivo, UsuarioActual actor) {
        AdjuntoRq a = guardar(null, archivo, actor, AdjuntoRq.Tipo.IMAGEN_EDITOR, EXTENSIONES_IMAGEN);
        return new ImagenSubida("/api/imagenes/" + a.getClaveAlmacenamiento());
    }

    @Transactional(readOnly = true)
    public Descarga descargar(Long id) {
        AdjuntoRq a = adjuntos.findByIdAndEliminadoEnIsNull(id).orElseThrow(() -> NegocioException.noEncontrado("Adjunto", id));
        return abrir(a);
    }

    @Transactional(readOnly = true)
    public Descarga imagen(String clave) {
        AdjuntoRq a = adjuntos.findByClaveAlmacenamientoAndTipoAndEliminadoEnIsNull(clave, AdjuntoRq.Tipo.IMAGEN_EDITOR)
            .orElseThrow(() -> NegocioException.noEncontrado("Imagen", clave));
        return abrir(a);
    }

    /** Borrado lógico: la fila queda para auditoría; el binario se elimina del almacenamiento. */
    @Transactional
    public void eliminar(Long id, UsuarioActual actor) {
        AdjuntoRq a = adjuntos.findByIdAndEliminadoEnIsNull(id).orElseThrow(() -> NegocioException.noEncontrado("Adjunto", id));
        if (!actor.esAdmin() && !a.getSubidoPor().equals(actor.id())) {
            throw NegocioException.prohibido("Solo quien subió el archivo o un administrador puede eliminarlo");
        }
        a.setEliminadoEn(Instant.now());
        try {
            almacenamiento.eliminar(a.getClaveAlmacenamiento());
        } catch (IOException e) {
            throw new IllegalStateException("No se pudo eliminar el archivo del almacenamiento", e);
        }
    }

    private AdjuntoRq guardar(Long rqId, MultipartFile archivo, UsuarioActual actor, AdjuntoRq.Tipo tipo, Set<String> permitidas) {
        Requerimiento rq = rqId == null ? null : exigirRq(rqId);
        if (archivo == null || archivo.isEmpty()) {
            throw NegocioException.invalido("ARCHIVO_VACIO", "El archivo está vacío");
        }
        long maximo = props.storage().maxBytes();
        if (archivo.getSize() > maximo) {
            throw NegocioException.invalido("ARCHIVO_GRANDE", "El archivo supera el máximo de " + (maximo / (1024 * 1024)) + " MB");
        }
        String nombre = limpiarNombre(archivo.getOriginalFilename());
        String ext = extension(nombre);
        if (!permitidas.contains(ext)) {
            throw NegocioException.invalido("EXTENSION_NO_PERMITIDA", "Tipo de archivo no permitido: ." + ext);
        }
        // Los adjuntos de un RQ se ordenan por cuenta (cliente) y RQ; las imágenes del editor no llevan carpeta.
        String carpeta = tipo == AdjuntoRq.Tipo.ADJUNTO && rq != null
            ? (rq.getCliente() == null ? "sin-cliente" : rq.getCliente().getNombre()) + "/" + rq.getCodigo() : null;
        String clave;
        try (InputStream in = archivo.getInputStream()) {
            clave = almacenamiento.guardar(in, carpeta, nombre);
        } catch (IOException e) {
            throw new IllegalStateException("No se pudo guardar el archivo", e);
        }
        AdjuntoRq a = new AdjuntoRq();
        a.setRqId(rqId);
        a.setNombreArchivo(nombre);
        a.setClaveAlmacenamiento(clave);
        // Las imágenes se sirven inline: el tipo sale de la extensión validada, nunca del cliente (evita HTML disfrazado).
        a.setTipoMime(tipo == AdjuntoRq.Tipo.IMAGEN_EDITOR ? mimeDeImagen(ext)
            : archivo.getContentType() == null ? "application/octet-stream" : archivo.getContentType());
        a.setTamanoBytes(archivo.getSize());
        a.setTipo(tipo);
        a.setSubidoPor(actor.id());
        return adjuntos.save(a);
    }

    private Descarga abrir(AdjuntoRq a) {
        try {
            return new Descarga(almacenamiento.cargar(a.getClaveAlmacenamiento()), a.getNombreArchivo(), a.getTipoMime());
        } catch (IOException e) {
            throw NegocioException.noEncontrado("Archivo", a.getId());
        }
    }

    private Requerimiento exigirRq(Long rqId) {
        return rqs.buscarActivo(rqId).orElseThrow(() -> NegocioException.noEncontrado("Requerimiento", rqId));
    }

    private static String limpiarNombre(String original) {
        String n = original == null ? "archivo" : original.replace('\\', '/');
        n = n.substring(n.lastIndexOf('/') + 1).trim();
        return n.isEmpty() ? "archivo" : (n.length() > 255 ? n.substring(n.length() - 255) : n);
    }

    private static String mimeDeImagen(String ext) {
        return switch (ext) {
            case "png" -> "image/png";
            case "gif" -> "image/gif";
            case "webp" -> "image/webp";
            default -> "image/jpeg";
        };
    }

    private static String extension(String nombre) {
        int i = nombre.lastIndexOf('.');
        return i < 0 ? "" : nombre.substring(i + 1).toLowerCase(Locale.ROOT);
    }
}
