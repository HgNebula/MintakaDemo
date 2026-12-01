package com.gestorrq.adjunto;

import com.gestorrq.adjunto.AdjuntoService.AdjuntoDto;
import com.gestorrq.adjunto.AdjuntoService.Descarga;
import com.gestorrq.adjunto.AdjuntoService.ImagenSubida;
import com.gestorrq.seguridad.UsuarioActual;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;

@RestController
@RequestMapping("/api")
public class AdjuntoController {

    private final AdjuntoService servicio;

    public AdjuntoController(AdjuntoService servicio) {
        this.servicio = servicio;
    }

    @GetMapping("/rqs/{rqId}/adjuntos")
    public List<AdjuntoDto> listar(@PathVariable Long rqId) {
        return servicio.listar(rqId);
    }

    /** Adjuntar documentos: todos los roles (QA también adjunta evidencias). */
    @PostMapping(path = "/rqs/{rqId}/adjuntos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public AdjuntoDto subir(@PathVariable Long rqId, @RequestPart("archivo") MultipartFile archivo) {
        return servicio.subir(rqId, archivo, UsuarioActual.actual());
    }

    /** Imágenes pegadas/insertadas en el editor enriquecido. */
    @PostMapping(path = "/rqs/{rqId}/imagenes", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA','DESARROLLADOR')")
    @ResponseStatus(HttpStatus.CREATED)
    public ImagenSubida subirImagen(@PathVariable Long rqId, @RequestPart("archivo") MultipartFile archivo) {
        return servicio.subirImagen(rqId, archivo, UsuarioActual.actual());
    }

    /** Imagen suelta (fondo, portada, páginas). Cualquier usuario autenticado. */
    @PostMapping(path = "/imagenes", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public ImagenSubida subirImagenSuelta(@RequestPart("archivo") MultipartFile archivo) {
        return servicio.subirImagenSuelta(archivo, UsuarioActual.actual());
    }

    @GetMapping("/adjuntos/{id}/descargar")
    public ResponseEntity<org.springframework.core.io.Resource> descargar(@PathVariable Long id) {
        return respuesta(servicio.descargar(id), ContentDisposition.attachment());
    }

    /** Público a propósito: <img> no envía Bearer. La clave es un UUID v4 no adivinable (ver BITACORA). */
    @GetMapping("/imagenes/{clave}")
    public ResponseEntity<org.springframework.core.io.Resource> imagen(@PathVariable String clave) {
        return respuesta(servicio.imagen(clave), ContentDisposition.inline());
    }

    @DeleteMapping("/adjuntos/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable Long id) {
        servicio.eliminar(id, UsuarioActual.actual());
    }

    private ResponseEntity<org.springframework.core.io.Resource> respuesta(Descarga d, ContentDisposition.Builder disposicion) {
        MediaType tipo;
        try {
            tipo = MediaType.parseMediaType(d.tipoMime());
        } catch (Exception e) {
            tipo = MediaType.APPLICATION_OCTET_STREAM;
        }
        return ResponseEntity.ok()
            .header(HttpHeaders.CONTENT_DISPOSITION, disposicion.filename(d.nombre(), StandardCharsets.UTF_8).build().toString())
            .header("X-Content-Type-Options", "nosniff")
            .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePrivate())
            .contentType(tipo)
            .body(d.recurso());
    }
}
