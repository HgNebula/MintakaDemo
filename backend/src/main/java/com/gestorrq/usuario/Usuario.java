package com.gestorrq.usuario;

import com.gestorrq.comun.Auditable;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.Instant;
import java.util.HashSet;
import java.util.Set;

@Entity
@Table(name = "usuarios")
@Getter
@Setter
public class Usuario extends Auditable {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 190)
    private String correo;

    @Column(nullable = false, length = 120)
    private String nombre;

    @Column(nullable = false)
    private boolean activo = true;

    @Column(name = "azure_oid", length = 64)
    private String azureOid;

    @Column(name = "ultimo_acceso")
    private Instant ultimoAcceso;

    /** Fondo elegido (estilo Trello): color:#hex | grad:clave | img:/api/imagenes/uuid */
    @Column(length = 300)
    private String fondo;

    @ManyToMany(fetch = FetchType.EAGER)
    @JoinTable(name = "usuario_roles",
        joinColumns = @JoinColumn(name = "usuario_id"),
        inverseJoinColumns = @JoinColumn(name = "rol_id"))
    private Set<Rol> roles = new HashSet<>();

    public Set<String> codigosRol() {
        Set<String> codigos = new HashSet<>();
        roles.forEach(r -> codigos.add(r.getCodigo()));
        return codigos;
    }
}
