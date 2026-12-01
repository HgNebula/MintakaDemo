package com.gestorrq.usuario;

import com.gestorrq.comun.NegocioException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Service
public class UsuarioService {

    private final UsuarioRepository usuarios;
    private final RolRepository roles;

    public UsuarioService(UsuarioRepository usuarios, RolRepository roles) {
        this.usuarios = usuarios;
        this.roles = roles;
    }

    @Transactional(readOnly = true)
    public List<UsuarioDto> listar(boolean soloActivos) {
        var lista = soloActivos ? usuarios.findByActivoTrueOrderByNombreAsc() : usuarios.findAllByOrderByNombreAsc();
        return lista.stream().map(UsuarioDto::de).toList();
    }

    @Transactional
    public UsuarioDto crear(String correo, String nombre, Set<String> codigosRol) {
        String normalizado = correo.trim().toLowerCase();
        if (usuarios.findByCorreoIgnoreCase(normalizado).isPresent()) {
            throw NegocioException.conflicto("USUARIO_DUPLICADO", "Ya existe un usuario con ese correo");
        }
        Usuario u = new Usuario();
        u.setCorreo(normalizado);
        u.setNombre(nombre.trim());
        u.setRoles(resolverRoles(codigosRol));
        return UsuarioDto.de(usuarios.save(u));
    }

    @Transactional
    public UsuarioDto actualizar(Long id, String nombre, Boolean activo, Set<String> codigosRol) {
        Usuario u = usuarios.findById(id).orElseThrow(() -> NegocioException.noEncontrado("Usuario", id));
        if (nombre != null && !nombre.isBlank()) u.setNombre(nombre.trim());
        if (activo != null) u.setActivo(activo);
        if (codigosRol != null) u.setRoles(resolverRoles(codigosRol));
        return UsuarioDto.de(u);
    }

    Set<Rol> resolverRoles(Set<String> codigos) {
        if (codigos == null || codigos.isEmpty()) {
            throw NegocioException.invalido("ROL_REQUERIDO", "El usuario debe tener al menos un rol");
        }
        List<Rol> encontrados = roles.findByCodigoIn(codigos);
        if (encontrados.size() != codigos.size()) {
            throw NegocioException.invalido("ROL_INVALIDO", "Alguno de los roles no existe");
        }
        return new HashSet<>(encontrados);
    }
}
