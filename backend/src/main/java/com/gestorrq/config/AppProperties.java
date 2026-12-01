package com.gestorrq.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app")
public record AppProperties(Jwt jwt, String corsOrigins, Auth auth, Azure azure, Storage storage) {

    public record Jwt(String secret, long ttlMinutes) {}

    /**
     * @param adminsIniciales correos (separados por coma) que reciben el rol ADMIN al entrar por Microsoft.
     *                        Resuelve el "huevo y la gallina" de producción: sin usuarios de prueba, nadie sería administrador.
     */
    public record Auth(boolean autoProvision, String rolPorDefecto, boolean devLogin, String adminsIniciales) {
        public java.util.Set<String> correosAdminInicial() {
            if (adminsIniciales == null || adminsIniciales.isBlank()) return java.util.Set.of();
            return java.util.Arrays.stream(adminsIniciales.split(","))
                .map(String::trim).filter(x -> !x.isEmpty()).map(String::toLowerCase)
                .collect(java.util.stream.Collectors.toUnmodifiableSet());
        }
    }

    public record Azure(String tenantId, String clientId) {
        public boolean configurado() {
            return tenantId != null && !tenantId.isBlank() && clientId != null && !clientId.isBlank();
        }
    }

    public record Storage(String tipo, String localRoot, long maxBytes, String azureConnectionString, String azureContenedor) {}
}
