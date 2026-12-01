package com.gestorrq.rq;

import com.gestorrq.comun.PaginaDto;
import com.gestorrq.rq.RqDtos.*;
import com.gestorrq.seguridad.UsuarioActual;
import jakarta.validation.Valid;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/rqs")
public class RqController {

    private static final int TAMANO_MAXIMO = 200;

    /** Campos por los que se permite ordenar (clave pública -> propiedad JPA). */
    private static final Map<String, String> ORDENABLES = Map.of(
        "codigo", "codigo",
        "titulo", "titulo",
        "cliente", "cliente.nombre",
        "estado", "estadoActual.orden",
        "fechaInicio", "fechaInicio",
        "fechaFin", "fechaFin",
        "creadoEn", "creadoEn",
        "actualizadoEn", "actualizadoEn");

    private final RqService servicio;

    public RqController(RqService servicio) {
        this.servicio = servicio;
    }

    @GetMapping
    public PaginaDto<RqResumenDto> listar(
        @RequestParam(defaultValue = "0") int pagina,
        @RequestParam(defaultValue = "50") int tamano,
        @RequestParam(defaultValue = "actualizadoEn") String orden,
        @RequestParam(defaultValue = "desc") String dir,
        @RequestParam(required = false) String q,
        @RequestParam(required = false) List<Integer> clienteId,
        @RequestParam(required = false) List<Integer> herramientaId,
        @RequestParam(required = false) List<Integer> estadoId,
        @RequestParam(required = false) Long responsableId,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
        @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta) {

        String propiedad = ORDENABLES.getOrDefault(orden, "actualizadoEn");
        Sort.Direction direccion = "asc".equalsIgnoreCase(dir) ? Sort.Direction.ASC : Sort.Direction.DESC;
        Pageable pageable = PageRequest.of(Math.max(pagina, 0), Math.min(Math.max(tamano, 1), TAMANO_MAXIMO),
            Sort.by(direccion, propiedad).and(Sort.by(Sort.Direction.DESC, "id")));
        return servicio.listar(new FiltroRq(q, clienteId, herramientaId, estadoId, responsableId, desde, hasta), pageable);
    }

    @GetMapping("/tablero")
    public List<ColumnaTableroDto> tablero(
        @RequestParam(required = false) String q,
        @RequestParam(required = false) List<Integer> clienteId,
        @RequestParam(required = false) List<Integer> herramientaId,
        @RequestParam(required = false) Long responsableId) {
        return servicio.tablero(new FiltroRq(q, clienteId, herramientaId, null, responsableId, null, null));
    }

    /** Calendario y cronograma: RQs cuyo período toca [desde, hasta] + los que aún no tienen fecha. */
    @GetMapping("/calendario")
    public CalendarioDto calendario(
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate desde,
        @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate hasta,
        @RequestParam(required = false) String q,
        @RequestParam(required = false) List<Integer> clienteId,
        @RequestParam(required = false) List<Integer> herramientaId,
        @RequestParam(required = false) List<Integer> estadoId,
        @RequestParam(required = false) Long responsableId) {
        return servicio.calendario(new FiltroRq(q, clienteId, herramientaId, estadoId, responsableId, null, null), desde, hasta);
    }

    @GetMapping("/{id}")
    public RqDetalleDto detalle(@PathVariable Long id) {
        return servicio.detalle(id);
    }

    @GetMapping("/{id}/historial")
    public List<HistorialItemDto> historial(@PathVariable Long id) {
        return servicio.historial(id);
    }

    @PostMapping
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA')")
    @ResponseStatus(HttpStatus.CREATED)
    public RqDetalleDto crear(@Valid @RequestBody CrearRqRequest req) {
        return servicio.crear(req, UsuarioActual.actual());
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA','DESARROLLADOR')")
    public RqDetalleDto actualizar(@PathVariable Long id, @Valid @RequestBody ActualizarRqRequest req) {
        return servicio.actualizar(id, req, UsuarioActual.actual());
    }

    @PutMapping("/{id}/contenido")
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA','DESARROLLADOR')")
    public RqDetalleDto contenido(@PathVariable Long id, @RequestBody ContenidoRequest req) {
        return servicio.guardarContenido(id, req, UsuarioActual.actual());
    }

    @PutMapping("/{id}/portada")
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA','DESARROLLADOR')")
    public RqDetalleDto portada(@PathVariable Long id, @RequestBody PortadaRequest req) {
        return servicio.cambiarPortada(id, req, UsuarioActual.actual());
    }

    @PutMapping("/{id}/responsables")
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA','DESARROLLADOR')")
    public RqDetalleDto responsables(@PathVariable Long id, @Valid @RequestBody ResponsablesRequest req) {
        return servicio.reemplazarResponsables(id, req.usuarioIds(), UsuarioActual.actual());
    }

    /** Cualquier usuario puede intentarlo; la matriz transiciones_permitidas decide según sus roles. */
    @PostMapping("/{id}/transicion")
    public RqDetalleDto transicion(@PathVariable Long id, @Valid @RequestBody TransicionRequest req) {
        return servicio.transicionar(id, req, UsuarioActual.actual());
    }

    @DeleteMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable Long id) {
        servicio.eliminar(id, UsuarioActual.actual());
    }
}
