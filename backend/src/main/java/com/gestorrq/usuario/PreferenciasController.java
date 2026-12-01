package com.gestorrq.usuario;

import com.gestorrq.comun.NegocioException;
import com.gestorrq.seguridad.UsuarioActual;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.util.regex.Pattern;

/** Preferencias personales (hoy: el fondo de pantalla, estilo Trello). */
@RestController
@RequestMapping("/api/preferencias")
public class PreferenciasController {

    public record FondoDto(String fondo) {}

    /** color:#RRGGBB | grad:clave | img:/api/imagenes/uuid — se valida para no guardar URLs externas arbitrarias. */
    private static final Pattern FONDO_VALIDO = Pattern.compile(
        "^(color:#[0-9A-Fa-f]{6}|grad:[a-z0-9-]{1,30}|img:/api/imagenes/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$");

    private final UsuarioRepository usuarios;

    public PreferenciasController(UsuarioRepository usuarios) {
        this.usuarios = usuarios;
    }

    @GetMapping("/fondo")
    @Transactional(readOnly = true)
    public FondoDto fondo() {
        return new FondoDto(usuarios.findById(UsuarioActual.actual().id()).map(Usuario::getFondo).orElse(null));
    }

    @PutMapping("/fondo")
    @Transactional
    public FondoDto cambiarFondo(@RequestBody FondoDto req) {
        String fondo = req.fondo() == null || req.fondo().isBlank() ? null : req.fondo().trim();
        if (fondo != null && !FONDO_VALIDO.matcher(fondo).matches()) {
            throw NegocioException.invalido("FONDO_INVALIDO", "Fondo no válido");
        }
        Usuario u = usuarios.findById(UsuarioActual.actual().id()).orElseThrow();
        u.setFondo(fondo);
        return new FondoDto(fondo);
    }
}
