package com.gestorrq.eliminacion;

import com.gestorrq.eliminacion.EliminacionService.*;
import com.gestorrq.eliminacion.SolicitudEliminacion.Estado;
import com.gestorrq.seguridad.UsuarioActual;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
public class EliminacionController {

    public record SolicitudRequest(@NotBlank @Size(max = 500) String motivo) {}

    public record ResolucionRequest(@Size(max = 500) String comentario) {}

    private final EliminacionService servicio;

    public EliminacionController(EliminacionService servicio) {
        this.servicio = servicio;
    }

    /** Resumen de lo que se perdería al eliminar el RQ (lo muestra el diálogo de confirmación). */
    @GetMapping("/rqs/{id}/impacto-eliminacion")
    public ImpactoDto impacto(@PathVariable Long id) {
        return servicio.impacto(id);
    }

    @PostMapping("/rqs/{id}/solicitud-eliminacion")
    @ResponseStatus(HttpStatus.CREATED)
    public SolicitudDto solicitar(@PathVariable Long id, @Valid @RequestBody SolicitudRequest req) {
        return servicio.solicitar(id, req.motivo(), UsuarioActual.actual());
    }

    @GetMapping("/solicitudes-eliminacion")
    @PreAuthorize("hasRole('ADMIN')")
    public List<SolicitudDto> listar(@RequestParam(defaultValue = "PENDIENTE") Estado estado) {
        return servicio.listar(estado);
    }

    @PostMapping("/solicitudes-eliminacion/{id}/aprobar")
    @PreAuthorize("hasRole('ADMIN')")
    public SolicitudDto aprobar(@PathVariable Long id, @Valid @RequestBody ResolucionRequest req) {
        return servicio.aprobar(id, req.comentario(), UsuarioActual.actual());
    }

    @PostMapping("/solicitudes-eliminacion/{id}/rechazar")
    @PreAuthorize("hasRole('ADMIN')")
    public SolicitudDto rechazar(@PathVariable Long id, @Valid @RequestBody ResolucionRequest req) {
        return servicio.rechazar(id, req.comentario(), UsuarioActual.actual());
    }

    @GetMapping("/papelera")
    @PreAuthorize("hasRole('ADMIN')")
    public List<EliminadoDto> papelera() {
        return servicio.papelera();
    }

    @PostMapping("/papelera/{id}/restaurar")
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void restaurar(@PathVariable Long id) {
        servicio.restaurar(id, UsuarioActual.actual());
    }
}
