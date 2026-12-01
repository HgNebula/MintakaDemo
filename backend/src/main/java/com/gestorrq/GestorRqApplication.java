package com.gestorrq;

import com.gestorrq.config.AppProperties;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class) // la autenticación es solo por JWT
@EnableConfigurationProperties(AppProperties.class)
@EnableScheduling // latido de las conexiones en vivo
@EnableJpaRepositories(considerNestedRepositories = true) // rq.Repositorios agrupa interfaces anidadas
public class GestorRqApplication {
    public static void main(String[] args) {
        SpringApplication.run(GestorRqApplication.class, args);
    }
}
