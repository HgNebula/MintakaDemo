package com.gestorrq.auth;

import com.gestorrq.config.AppProperties;
import com.gestorrq.seguridad.UsuarioActual;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

    public record DevLoginRequest(@NotBlank String correo) {}

    public record MicrosoftLoginRequest(@NotBlank String idToken) {}

    /** Qué métodos de login ofrece este entorno (el frontend decide qué botones mostrar). */
    public record ConfigAuth(boolean microsoft, boolean dev, String tenantId, String clientId, List<String> correosDev) {}

    public record Yo(Long id, String correo, String nombre, List<String> roles) {}

    private final AuthService auth;
    private final AppProperties props;

    public AuthController(AuthService auth, AppProperties props) {
        this.auth = auth;
        this.props = props;
    }

    @GetMapping("/config")
    public ConfigAuth config() {
        boolean ms = auth.microsoftHabilitado();
        boolean dev = auth.devLoginActivo();
        return new ConfigAuth(ms, dev,
            ms ? props.azure().tenantId() : null, ms ? props.azure().clientId() : null,
            dev
                ? List.of("admin@dev.local", "analista@dev.local", "dev@dev.local", "qa@dev.local")
                : List.of());
    }

    @PostMapping("/dev-login")
    public AuthService.Sesion devLogin(@Valid @RequestBody DevLoginRequest req) {
        return auth.loginDev(req.correo());
    }

    @PostMapping("/microsoft")
    public AuthService.Sesion microsoft(@Valid @RequestBody MicrosoftLoginRequest req) {
        return auth.loginMicrosoft(req.idToken());
    }

    @GetMapping("/me")
    public Yo me() {
        UsuarioActual u = UsuarioActual.actual();
        return new Yo(u.id(), u.correo(), u.nombre(), u.roles().stream().sorted().toList());
    }
}
