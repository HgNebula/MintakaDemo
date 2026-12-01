package com.gestorrq.pagina;

import com.gestorrq.pagina.Pagina.Ambito;
import com.gestorrq.pagina.PaginaService.*;
import com.gestorrq.seguridad.UsuarioActual;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/paginas")
public class PaginaController {

    private final PaginaService servicio;

    public PaginaController(PaginaService servicio) {
        this.servicio = servicio;
    }

    /** ?ambito=RQ&rqId=… | ?ambito=PRIVADA | ?ambito=COMPARTIDA | ?q=texto (busca en todo lo visible) */
    @GetMapping
    public List<PaginaResumenDto> listar(@RequestParam(required = false) Ambito ambito, @RequestParam(required = false) Long rqId,
                                         @RequestParam(required = false) String q) {
        return servicio.listar(ambito, rqId, q, UsuarioActual.actual());
    }

    @GetMapping("/{id}")
    public PaginaDetalleDto detalle(@PathVariable Long id) {
        return servicio.detalle(id, UsuarioActual.actual());
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PaginaDetalleDto crear(@RequestBody CrearPaginaRequest req) {
        return servicio.crear(req, UsuarioActual.actual());
    }

    @PutMapping("/{id}")
    public PaginaDetalleDto actualizar(@PathVariable Long id, @RequestBody ActualizarPaginaRequest req) {
        return servicio.actualizar(id, req, UsuarioActual.actual());
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void eliminar(@PathVariable Long id) {
        servicio.eliminar(id, UsuarioActual.actual());
    }
}
