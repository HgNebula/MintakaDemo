package com.gestorrq.seguridad;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;

import java.util.Set;

/** Principal reconstruido desde el JWT (sin consultar la BD en cada petición). */
public record UsuarioActual(Long id, String correo, String nombre, Set<String> roles) {

    public static UsuarioActual actual() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || !(auth.getPrincipal() instanceof UsuarioActual u)) {
            throw new IllegalStateException("No hay usuario autenticado en el contexto");
        }
        return u;
    }

    public boolean tieneRol(String codigo) {
        return roles.contains(codigo);
    }

    public boolean esAdmin() {
        return roles.contains("ADMIN");
    }
}
