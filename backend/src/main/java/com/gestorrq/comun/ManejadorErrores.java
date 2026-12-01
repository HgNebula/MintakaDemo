package com.gestorrq.comun;

import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice
public class ManejadorErrores {
    private static final Logger log = LoggerFactory.getLogger(ManejadorErrores.class);

    public record ErrorDto(String codigo, String mensaje, Map<String, String> campos) {}

    @ExceptionHandler(NegocioException.class)
    ResponseEntity<ErrorDto> negocio(NegocioException e) {
        return ResponseEntity.status(e.getStatus()).body(new ErrorDto(e.getCodigo(), e.getMessage(), null));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ResponseEntity<ErrorDto> validacion(MethodArgumentNotValidException e) {
        Map<String, String> campos = new LinkedHashMap<>();
        e.getBindingResult().getFieldErrors().forEach(f -> campos.putIfAbsent(f.getField(), f.getDefaultMessage()));
        return ResponseEntity.badRequest().body(new ErrorDto("VALIDACION", "Datos inválidos", campos));
    }

    @ExceptionHandler(ConstraintViolationException.class)
    ResponseEntity<ErrorDto> restricciones(ConstraintViolationException e) {
        return ResponseEntity.badRequest().body(new ErrorDto("VALIDACION", e.getMessage(), null));
    }

    @ExceptionHandler(AccessDeniedException.class)
    ResponseEntity<ErrorDto> denegado(AccessDeniedException e) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ErrorDto("PROHIBIDO", "No tienes permiso para esta acción", null));
    }

    @ExceptionHandler(ObjectOptimisticLockingFailureException.class)
    ResponseEntity<ErrorDto> bloqueo(ObjectOptimisticLockingFailureException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(new ErrorDto("CONFLICTO_VERSION", "Alguien más modificó este registro. Recarga e inténtalo de nuevo.", null));
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    ResponseEntity<ErrorDto> integridad(DataIntegrityViolationException e) {
        log.warn("Violación de integridad: {}", e.getMostSpecificCause().getMessage());
        return ResponseEntity.status(HttpStatus.CONFLICT)
            .body(new ErrorDto("INTEGRIDAD", "La operación viola una restricción de datos (duplicado o referencia inválida)", null));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ErrorDto> tamano(MaxUploadSizeExceededException e) {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).body(new ErrorDto("ARCHIVO_GRANDE", "El archivo supera el tamaño máximo permitido (8 MB)", null));
    }

    /** Un navegador cerró la pestaña mientras tenía abierto el flujo en vivo: es normal, no un error del servidor. */
    @ExceptionHandler({java.io.IOException.class, org.springframework.web.context.request.async.AsyncRequestNotUsableException.class})
    ResponseEntity<ErrorDto> ioError(Exception e) {
        String m = String.valueOf(e.getMessage());
        boolean desconexion = e instanceof org.springframework.web.context.request.async.AsyncRequestNotUsableException
            || m.contains("Connection reset") || m.contains("Broken pipe") || m.contains("anulado") || m.contains("cerrad");
        if (desconexion) {
            log.debug("Cliente desconectado: {}", m);
            return null; // la respuesta ya no se puede escribir
        }
        log.error("Error de E/S", e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(new ErrorDto("ERROR_INTERNO", "Error interno del servidor", null));
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<ErrorDto> inesperado(Exception e) {
        log.error("Error no controlado", e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(new ErrorDto("ERROR_INTERNO", "Error interno del servidor", null));
    }
}
