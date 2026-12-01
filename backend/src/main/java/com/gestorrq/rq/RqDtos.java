package com.gestorrq.rq;

import com.gestorrq.comun.IdNombre;
import com.gestorrq.flujo.FlujoService.EstadoDto;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/** DTOs del módulo de requerimientos. */
public final class RqDtos {
    private RqDtos() {}

    public record ResponsableDto(Long usuarioId, String nombre, String correo, String rolEnRq) {}

    public record RqResumenDto(Long id, String codigo, String titulo, IdNombre cliente, List<IdNombre> herramientas,
                               EstadoDto estado, LocalDate fechaInicio, LocalDate fechaFin,
                               Long duracionDias, boolean enCurso, List<ResponsableDto> responsables,
                               String extracto, int adjuntos, int comentarios, int checklistTotal, int checklistHechos,
                               String portadaUrl, String portadaColor, Long version, Instant creadoEn, Instant actualizadoEn) {}

    public record ComentarioDto(Long id, Long usuarioId, String usuario, String texto, Instant creadoEn) {}

    public record ChecklistItemDto(Long id, String texto, boolean hecho, int orden) {}

    public record TextoRequest(@NotBlank @Size(max = 2000) String texto) {}

    public record ItemChecklistRequest(@Size(max = 255) String texto, Boolean hecho) {}

    public record RqDetalleDto(RqResumenDto rq, Map<String, Object> contenido, Long contenidoVersion, String creadoPor) {}

    public record ColumnaTableroDto(EstadoDto estado, long total, List<RqResumenDto> items) {}

    public record HistorialItemDto(String tipo, Instant fecha, String usuario, String campo,
                                   String anterior, String nuevo, String comentario) {}

    // ---- requests ----

    public record CrearRqRequest(
        @Pattern(regexp = "^RQEC\\d{7}$", message = "El código debe tener el formato RQEC0000000") String codigo,
        @NotBlank @Size(max = 255) String titulo,
        Integer clienteId, List<Integer> herramientaIds,
        LocalDate fechaInicio, LocalDate fechaFin,
        List<Long> responsableIds) {}

    /** PUT con todos los campos editables (null en una fecha/relación = borrar el valor). */
    public record ActualizarRqRequest(
        @NotBlank @Size(max = 255) String titulo,
        Integer clienteId, List<Integer> herramientaIds,
        LocalDate fechaInicio, LocalDate fechaFin,
        Long version) {}

    public record PortadaRequest(String url, String color) {}

    public record ContenidoRequest(Map<String, Object> contenido, Long version) {}

    public record ResponsablesRequest(@NotNull List<Long> usuarioIds) {}

    public record TransicionRequest(@NotNull Integer estadoDestinoId, @Size(max = 500) String comentario) {}

    /**
     * Filtros de la grilla. ventanaDesde/ventanaHasta (calendario y cronograma) traen los RQs cuyo período
     * [inicio, fin] toca esa ventana; sinFecha = solo los que aún no tienen fecha de inicio.
     */
    public record FiltroRq(String q, List<Integer> clienteIds, List<Integer> herramientaIds, List<Integer> estadoIds,
                           Long responsableId, LocalDate desde, LocalDate hasta,
                           LocalDate ventanaDesde, LocalDate ventanaHasta, boolean sinFecha) {

        public FiltroRq(String q, List<Integer> clienteIds, List<Integer> herramientaIds, List<Integer> estadoIds,
                        Long responsableId, LocalDate desde, LocalDate hasta) {
            this(q, clienteIds, herramientaIds, estadoIds, responsableId, desde, hasta, null, null, false);
        }

        public FiltroRq conVentana(LocalDate desde, LocalDate hasta) {
            return new FiltroRq(q, clienteIds, herramientaIds, estadoIds, responsableId, this.desde, this.hasta, desde, hasta, false);
        }

        public FiltroRq soloSinFecha() {
            return new FiltroRq(q, clienteIds, herramientaIds, estadoIds, responsableId, this.desde, this.hasta, null, null, true);
        }
    }

    /** Datos para calendario y cronograma: RQs con fechas en la ventana + los que aún no tienen fecha. */
    public record CalendarioDto(List<RqResumenDto> programados, boolean truncado, List<RqResumenDto> sinFecha) {}
}
