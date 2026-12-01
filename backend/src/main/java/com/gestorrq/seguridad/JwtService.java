package com.gestorrq.seguridad;

import com.gestorrq.config.AppProperties;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;

/** Emite y valida el JWT propio de la aplicación (HS256). */
@Service
public class JwtService {
    private static final Logger log = LoggerFactory.getLogger(JwtService.class);

    private final JwtEncoder encoder;
    private final JwtDecoder decoder;
    private final long ttlMinutes;

    public JwtService(AppProperties props) {
        byte[] secreto;
        String configurado = props.jwt().secret();
        if (configurado == null || configurado.isBlank()) {
            secreto = new byte[48];
            new SecureRandom().nextBytes(secreto);
            log.warn("JWT_SECRET no definido: se generó un secreto temporal; las sesiones se pierden al reiniciar.");
        } else {
            secreto = configurado.getBytes(StandardCharsets.UTF_8);
            if (secreto.length < 32) {
                throw new IllegalStateException("JWT_SECRET debe tener al menos 32 caracteres");
            }
        }
        SecretKey key = new SecretKeySpec(secreto, "HmacSHA256");
        this.encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
        this.decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        this.ttlMinutes = props.jwt().ttlMinutes();
    }

    public String emitir(UsuarioActual u) {
        Instant ahora = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
            .issuer("gestor-rq")
            .subject(String.valueOf(u.id()))
            .issuedAt(ahora)
            .expiresAt(ahora.plus(ttlMinutes, ChronoUnit.MINUTES))
            .claim("correo", u.correo())
            .claim("nombre", u.nombre())
            .claim("roles", List.copyOf(u.roles()))
            .build();
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }

    public Optional<UsuarioActual> validar(String token) {
        try {
            Jwt jwt = decoder.decode(token);
            List<String> roles = jwt.getClaimAsStringList("roles");
            return Optional.of(new UsuarioActual(
                Long.valueOf(jwt.getSubject()),
                jwt.getClaimAsString("correo"),
                jwt.getClaimAsString("nombre"),
                roles == null ? java.util.Set.of() : new HashSet<>(roles)));
        } catch (JwtException | NumberFormatException e) {
            return Optional.empty();
        }
    }
}
