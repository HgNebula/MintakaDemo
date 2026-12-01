package com.gestorrq.seguridad;

import com.gestorrq.comun.NegocioException;
import com.gestorrq.config.AppProperties;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.stereotype.Component;

/**
 * Valida el id_token que entrega Microsoft Entra ID (firma por JWKS, emisor del tenant y audiencia = client id).
 * Si AZURE_TENANT_ID / AZURE_CLIENT_ID no están definidos, el login Microsoft queda deshabilitado.
 */
@Component
public class MicrosoftTokenValidator {

    public record IdentidadMicrosoft(String oid, String correo, String nombre) {}

    private final JwtDecoder decoder;

    public MicrosoftTokenValidator(AppProperties props) {
        AppProperties.Azure azure = props.azure();
        if (azure.configurado()) {
            String tenant = azure.tenantId();
            NimbusJwtDecoder nimbus = NimbusJwtDecoder
                .withJwkSetUri("https://login.microsoftonline.com/" + tenant + "/discovery/v2.0/keys").build();
            OAuth2TokenValidator<Jwt> emisor = JwtValidators.createDefaultWithIssuer("https://login.microsoftonline.com/" + tenant + "/v2.0");
            OAuth2TokenValidator<Jwt> audiencia = jwt -> jwt.getAudience() != null && jwt.getAudience().contains(azure.clientId())
                ? OAuth2TokenValidatorResult.success()
                : OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token", "Audiencia inválida", null));
            nimbus.setJwtValidator(new DelegatingOAuth2TokenValidator<>(emisor, audiencia));
            this.decoder = nimbus;
        } else {
            this.decoder = null;
        }
    }

    public boolean habilitado() {
        return decoder != null;
    }

    public IdentidadMicrosoft validar(String idToken) {
        if (decoder == null) {
            throw new NegocioException(HttpStatus.SERVICE_UNAVAILABLE, "MICROSOFT_NO_CONFIGURADO",
                "El login con Microsoft aún no está configurado en este entorno");
        }
        Jwt jwt;
        try {
            jwt = decoder.decode(idToken);
        } catch (JwtException e) {
            throw new NegocioException(HttpStatus.UNAUTHORIZED, "TOKEN_INVALIDO", "Token de Microsoft inválido");
        }
        String correo = primero(jwt.getClaimAsString("preferred_username"), jwt.getClaimAsString("email"), jwt.getClaimAsString("upn"));
        if (correo == null) {
            throw new NegocioException(HttpStatus.UNAUTHORIZED, "TOKEN_INVALIDO", "El token no incluye correo");
        }
        String nombre = primero(jwt.getClaimAsString("name"), correo);
        return new IdentidadMicrosoft(jwt.getClaimAsString("oid"), correo.toLowerCase(), nombre);
    }

    private static String primero(String... valores) {
        for (String v : valores) if (v != null && !v.isBlank()) return v;
        return null;
    }
}
