package com.gestorrq.usuario;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Set;

@RestController
@RequestMapping("/api/usuarios")
public class UsuarioController {

    public record CrearUsuarioRequest(@NotBlank @Email String correo, @NotBlank String nombre, @NotEmpty Set<String> roles) {}

    public record ActualizarUsuarioRequest(String nombre, Boolean activo, Set<String> roles) {}

    private final UsuarioService servicio;
    private final RolRepository roles;

    public UsuarioController(UsuarioService servicio, RolRepository roles) {
        this.servicio = servicio;
        this.roles = roles;
    }

    /** Lista para selectores (responsables). Cualquier usuario autenticado. */
    @GetMapping
    public List<UsuarioDto> listar(@RequestParam(defaultValue = "true") boolean soloActivos) {
        return servicio.listar(soloActivos);
    }

    @GetMapping("/roles")
    public List<String> codigosRol() {
        return roles.findAll().stream().map(Rol::getCodigo).sorted().toList();
    }

    @PostMapping
    @PreAuthorize("hasRole('ADMIN')")
    @ResponseStatus(HttpStatus.CREATED)
    public UsuarioDto crear(@Valid @RequestBody CrearUsuarioRequest req) {
        return servicio.crear(req.correo(), req.nombre(), req.roles());
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public UsuarioDto actualizar(@PathVariable Long id, @RequestBody ActualizarUsuarioRequest req) {
        return servicio.actualizar(id, req.nombre(), req.activo(), req.roles());
    }
}
