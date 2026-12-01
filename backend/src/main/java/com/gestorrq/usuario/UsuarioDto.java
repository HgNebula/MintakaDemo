package com.gestorrq.usuario;

import java.util.List;

public record UsuarioDto(Long id, String correo, String nombre, boolean activo, List<String> roles) {

    public static UsuarioDto de(Usuario u) {
        return new UsuarioDto(u.getId(), u.getCorreo(), u.getNombre(), u.isActivo(),
            u.codigosRol().stream().sorted().toList());
    }
}
