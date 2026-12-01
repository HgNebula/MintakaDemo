package com.gestorrq.auth;

import com.gestorrq.comun.NegocioException;
import com.gestorrq.config.AppProperties;
import com.gestorrq.seguridad.JwtService;
import com.gestorrq.seguridad.MicrosoftTokenValidator;
import com.gestorrq.usuario.Rol;
import com.gestorrq.usuario.RolRepository;
import com.gestorrq.usuario.Usuario;
import com.gestorrq.usuario.UsuarioRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class AuthServiceTest {

    private UsuarioRepository usuarios;
    private RolRepository roles;
    private MicrosoftTokenValidator microsoft;
    private JwtService jwt;

    @BeforeEach
    void preparar() {
        usuarios = mock(UsuarioRepository.class);
        roles = mock(RolRepository.class);
        microsoft = mock(MicrosoftTokenValidator.class);
        jwt = mock(JwtService.class);
        when(jwt.emitir(any())).thenReturn("token");
        when(usuarios.save(any(Usuario.class))).thenAnswer(i -> i.getArgument(0));
        when(roles.findByCodigo(anyString())).thenAnswer(i -> Optional.of(rol(i.getArgument(0))));
    }

    private static Rol rol(String codigo) {
        Rol r = new Rol();
        r.setCodigo(codigo);
        r.setNombre(codigo);
        return r;
    }

    private AuthService servicio(boolean devLogin, String admins) {
        var props = new AppProperties(null, "", new AppProperties.Auth(true, "ANALISTA", devLogin, admins),
            new AppProperties.Azure("t", "c"), null);
        return new AuthService(usuarios, roles, jwt, microsoft, props);
    }

    private void identidad(String correo) {
        when(microsoft.validar(anyString())).thenReturn(new MicrosoftTokenValidator.IdentidadMicrosoft("oid-1", correo, "Nombre"));
        when(usuarios.findByAzureOid(anyString())).thenReturn(Optional.empty());
        when(usuarios.findByCorreoIgnoreCase(anyString())).thenReturn(Optional.empty());
    }

    @Test
    void elCorreoDeAdminsInicialesEntraComoAdmin() {
        identidad("ana@empresa.com");
        var sesion = servicio(false, "Ana@Empresa.com, otro@empresa.com").loginMicrosoft("x");
        assertTrue(sesion.usuario().roles().contains("ADMIN"), sesion.usuario().roles().toString());
    }

    @Test
    void cualquierOtroUsuarioEntraComoAnalista() {
        identidad("ana@empresa.com");
        var sesion = servicio(false, "ana@empresa.com").loginMicrosoft("x");
        assertEquals(java.util.List.of("ANALISTA"), sesion.usuario().roles());
    }

    @Test
    void unUsuarioExistenteListadoComoAdminInicialSePromueve() {
        Usuario u = new Usuario();
        u.setCorreo("ana@empresa.com");
        u.setNombre("Ana");
        u.getRoles().add(rol("ANALISTA"));
        when(microsoft.validar(anyString())).thenReturn(new MicrosoftTokenValidator.IdentidadMicrosoft("oid-1", "ana@empresa.com", "Ana"));
        when(usuarios.findByAzureOid(anyString())).thenReturn(Optional.empty());
        when(usuarios.findByCorreoIgnoreCase(anyString())).thenReturn(Optional.of(u));
        var sesion = servicio(false, "ana@empresa.com").loginMicrosoft("x");
        assertTrue(sesion.usuario().roles().contains("ADMIN"));
    }

    @Test
    void elLoginDeDesarrolloSeApagaSolaSiMicrosoftEstaConfigurado() {
        when(microsoft.habilitado()).thenReturn(true);
        var s = servicio(true, "");
        assertFalse(s.devLoginActivo());
        assertThrows(NegocioException.class, () -> s.loginDev("admin@dev.local"));
    }

    @Test
    void elLoginDeDesarrolloFuncionaSinMicrosoft() {
        when(microsoft.habilitado()).thenReturn(false);
        assertTrue(servicio(true, "").devLoginActivo());
    }
}
