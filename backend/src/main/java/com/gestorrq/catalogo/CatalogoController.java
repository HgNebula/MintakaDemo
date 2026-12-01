package com.gestorrq.catalogo;

import com.gestorrq.comun.NegocioException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Catálogos simples: clientes y herramientas. Lectura para todos; alta/edición para ADMIN y ANALISTA. */
@RestController
@RequestMapping("/api")
public class CatalogoController {

    public record ItemCatalogo(Integer id, String nombre, boolean activo) {}

    public record NombreRequest(@NotBlank String nombre, Boolean activo) {}

    private final ClienteRepository clientes;
    private final HerramientaRepository herramientas;

    public CatalogoController(ClienteRepository clientes, HerramientaRepository herramientas) {
        this.clientes = clientes;
        this.herramientas = herramientas;
    }

    @GetMapping("/clientes")
    public List<ItemCatalogo> clientes(@RequestParam(defaultValue = "true") boolean soloActivos) {
        var lista = soloActivos ? clientes.findByActivoTrueOrderByNombreAsc() : clientes.findAllByOrderByNombreAsc();
        return lista.stream().map(c -> new ItemCatalogo(c.getId(), c.getNombre(), c.isActivo())).toList();
    }

    @PostMapping("/clientes")
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA')")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ItemCatalogo crearCliente(@Valid @RequestBody NombreRequest req) {
        if (clientes.existsByNombreIgnoreCase(req.nombre().trim())) {
            throw NegocioException.conflicto("CLIENTE_DUPLICADO", "Ya existe un cliente con ese nombre");
        }
        Cliente c = new Cliente();
        c.setNombre(req.nombre().trim());
        c = clientes.save(c);
        return new ItemCatalogo(c.getId(), c.getNombre(), c.isActivo());
    }

    @PutMapping("/clientes/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA')")
    @Transactional
    public ItemCatalogo editarCliente(@PathVariable Integer id, @Valid @RequestBody NombreRequest req) {
        Cliente c = clientes.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Cliente", id));
        c.setNombre(req.nombre().trim());
        if (req.activo() != null) c.setActivo(req.activo());
        return new ItemCatalogo(c.getId(), c.getNombre(), c.isActivo());
    }

    @GetMapping("/herramientas")
    public List<ItemCatalogo> herramientas(@RequestParam(defaultValue = "true") boolean soloActivas) {
        var lista = soloActivas ? herramientas.findByActivoTrueOrderByNombreAsc() : herramientas.findAllByOrderByNombreAsc();
        return lista.stream().map(h -> new ItemCatalogo(h.getId(), h.getNombre(), h.isActivo())).toList();
    }

    @PostMapping("/herramientas")
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA')")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public ItemCatalogo crearHerramienta(@Valid @RequestBody NombreRequest req) {
        if (herramientas.existsByNombreIgnoreCase(req.nombre().trim())) {
            throw NegocioException.conflicto("HERRAMIENTA_DUPLICADA", "Ya existe una herramienta con ese nombre");
        }
        Herramienta h = new Herramienta();
        h.setNombre(req.nombre().trim());
        h = herramientas.save(h);
        return new ItemCatalogo(h.getId(), h.getNombre(), h.isActivo());
    }

    @PutMapping("/herramientas/{id}")
    @PreAuthorize("hasAnyRole('ADMIN','ANALISTA')")
    @Transactional
    public ItemCatalogo editarHerramienta(@PathVariable Integer id, @Valid @RequestBody NombreRequest req) {
        Herramienta h = herramientas.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Herramienta", id));
        h.setNombre(req.nombre().trim());
        if (req.activo() != null) h.setActivo(req.activo());
        return new ItemCatalogo(h.getId(), h.getNombre(), h.isActivo());
    }
}
