package com.gestorrq.usuario;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface UsuarioRepository extends JpaRepository<Usuario, Long> {
    Optional<Usuario> findByCorreoIgnoreCase(String correo);

    Optional<Usuario> findByAzureOid(String azureOid);

    List<Usuario> findByActivoTrueOrderByNombreAsc();

    List<Usuario> findAllByOrderByNombreAsc();

    List<Usuario> findByIdIn(Collection<Long> ids);

    @org.springframework.data.jpa.repository.Query("select u.id from Usuario u join u.roles r where r.codigo = :rol and u.activo = true")
    List<Long> idsPorRol(@org.springframework.data.repository.query.Param("rol") String rol);
}
