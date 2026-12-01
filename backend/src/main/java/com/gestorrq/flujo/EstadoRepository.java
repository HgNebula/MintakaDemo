package com.gestorrq.flujo;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface EstadoRepository extends JpaRepository<Estado, Integer> {
    List<Estado> findAllByOrderByOrdenAsc();

    Optional<Estado> findFirstByEsInicialTrue();
}
