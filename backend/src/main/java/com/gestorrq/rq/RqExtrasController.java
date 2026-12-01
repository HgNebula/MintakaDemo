package com.gestorrq.rq;

import com.gestorrq.rq.RqDtos.ChecklistItemDto;
import com.gestorrq.rq.RqDtos.ComentarioDto;
import com.gestorrq.rq.RqDtos.ItemChecklistRequest;
import com.gestorrq.rq.RqDtos.TextoRequest;
import com.gestorrq.seguridad.UsuarioActual;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
public class RqExtrasController {

    private final RqExtrasService servicio;

    public RqExtrasController(RqExtrasService servicio) {
        this.servicio = servicio;
    }

    @GetMapping("/rqs/{rqId}/comentarios")
    public List<ComentarioDto> comentarios(@PathVariable Long rqId) {
        return servicio.comentarios(rqId);
    }

    @PostMapping("/rqs/{rqId}/comentarios")
    @ResponseStatus(HttpStatus.CREATED)
    public ComentarioDto comentar(@PathVariable Long rqId, @Valid @RequestBody TextoRequest req) {
        return servicio.comentar(rqId, req.texto(), UsuarioActual.actual());
    }

    @DeleteMapping("/comentarios/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void borrarComentario(@PathVariable Long id) {
        servicio.borrarComentario(id, UsuarioActual.actual());
    }

    @GetMapping("/rqs/{rqId}/checklist")
    public List<ChecklistItemDto> checklist(@PathVariable Long rqId) {
        return servicio.checklist(rqId);
    }

    @PostMapping("/rqs/{rqId}/checklist")
    @ResponseStatus(HttpStatus.CREATED)
    public ChecklistItemDto agregar(@PathVariable Long rqId, @Valid @RequestBody TextoRequest req) {
        return servicio.agregarItem(rqId, req.texto(), UsuarioActual.actual());
    }

    @PutMapping("/checklist/{id}")
    public ChecklistItemDto actualizar(@PathVariable Long id, @Valid @RequestBody ItemChecklistRequest req) {
        return servicio.actualizarItem(id, req.texto(), req.hecho(), UsuarioActual.actual());
    }

    @DeleteMapping("/checklist/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void borrar(@PathVariable Long id) {
        servicio.borrarItem(id, UsuarioActual.actual());
    }
}
