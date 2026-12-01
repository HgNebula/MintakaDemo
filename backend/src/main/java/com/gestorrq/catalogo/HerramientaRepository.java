package com.gestorrq.catalogo;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface HerramientaRepository extends JpaRepository<Herramienta, Integer> {
    List<Herramienta> findAllByOrderByNombreAsc();

    List<Herramienta> findByActivoTrueOrderByNombreAsc();

    boolean existsByNombreIgnoreCase(String nombre);
}
