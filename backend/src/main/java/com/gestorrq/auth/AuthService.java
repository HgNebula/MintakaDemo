package com.gestorrq.auth;

import com.gestorrq.comun.NegocioException;
import com.gestorrq.config.AppProperties;
import com.gestorrq.seguridad.JwtService;
import com.gestorrq.seguridad.MicrosoftTokenValidator;
import com.gestorrq.seguridad.UsuarioActual;
import com.gestorrq.usuario.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Set;

@Service
public class AuthService {

    public record Sesion(String token, UsuarioDto usuario) {}

    private final UsuarioRepository usuarios;
    private final RolRepository roles;
    private final JwtService jwt;
    private final MicrosoftTokenValidator microsoft;
    private final AppProperties props;

    public AuthService(UsuarioRepository usuarios, RolRepository roles, JwtService jwt,
                       MicrosoftTokenValidator microsoft, AppProperties props) {
        this.usuarios = usuarios;
        this.roles = roles;
        this.jwt = jwt;
        this.microsoft = microsoft;
        this.props = props;
    }

    /** Solo perfil dev: entra con un correo ya registrado, sin contraseña. */
    @Transactional
    public Sesion loginDev(String correo) {
        if (!devLoginActivo()) {
            throw new NegocioException(HttpStatus.NOT_FOUND, "NO_DISPONIBLE", "Login de desarrollo deshabilitado");
        }
        Usuario u = usuarios.findByCorreoIgnoreCase(correo.trim())
            .orElseThrow(() -> new NegocioException(HttpStatus.UNAUTHORIZED, "CREDENCIALES", "Usuario no registrado"));
        return abrirSesion(u);
    }

    @Transactional
    public Sesion loginMicrosoft(String idToken) {
        var identidad = microsoft.validar(idToken);
        Usuario u = usuarios.findByAzureOid(identidad.oid())
            .or(() -> usuarios.findByCorreoIgnoreCase(identidad.correo()))
            .orElseGet(() -> aprovisionar(identidad));
        if (u.getAzureOid() == null) u.setAzureOid(identidad.oid());
        asegurarAdminInicial(u);
        return abrirSesion(u);
    }

    public boolean microsoftHabilitado() {
        return microsoft.habilitado();
    }

    /** El login sin Microsoft solo existe en desarrollo: si Microsoft está configurado, se desactiva solo (defensa ante un perfil mal puesto). */
    public boolean devLoginActivo() {
        return props.auth().devLogin() && !microsoft.habilitado();
    }

    private Usuario aprovisionar(MicrosoftTokenValidator.IdentidadMicrosoft id) {
        if (!props.auth().autoProvision()) {
            throw new NegocioException(HttpStatus.FORBIDDEN, "USUARIO_NO_REGISTRADO",
                "Tu cuenta no está registrada en la plataforma. Pide a un administrador que te dé acceso.");
        }
        String codigoRol = props.auth().correosAdminInicial().contains(id.correo()) ? "ADMIN" : props.auth().rolPorDefecto();
        Rol rol = roles.findByCodigo(codigoRol)
            .orElseThrow(() -> new IllegalStateException("Rol inexistente: " + codigoRol));
        Usuario u = new Usuario();
        u.setCorreo(id.correo());
        u.setNombre(id.nombre());
        u.setAzureOid(id.oid());
        u.setRoles(Set.of(rol));
        return usuarios.save(u);
    }

    /** Quien figura en ADMIN_EMAILS es administrador aunque ya existiera (p. ej. pre-registrado con otro rol). */
    private void asegurarAdminInicial(Usuario u) {
        if (!props.auth().correosAdminInicial().contains(u.getCorreo().toLowerCase()) || u.codigosRol().contains("ADMIN")) return;
        roles.findByCodigo("ADMIN").ifPresent(r -> {
            var nuevos = new java.util.HashSet<>(u.getRoles());
            nuevos.add(r);
            u.setRoles(nuevos);
        });
    }

    private Sesion abrirSesion(Usuario u) {
        if (!u.isActivo()) {
            throw new NegocioException(HttpStatus.FORBIDDEN, "USUARIO_INACTIVO", "Tu usuario está desactivado");
        }
        u.setUltimoAcceso(Instant.now());
        var actual = new UsuarioActual(u.getId(), u.getCorreo(), u.getNombre(), u.codigosRol());
        return new Sesion(jwt.emitir(actual), UsuarioDto.de(u));
    }
}
