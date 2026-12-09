package es.florida.vet.repository;

import es.florida.vet.entity.Usuario;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface UsuarioRepository extends JpaRepository<Usuario, Long> {
    Optional<Usuario> findByUsername(String username);

    long countByRolAndActivoTrue(es.florida.vet.enums.Rol rol);

    java.util.List<Usuario> findAllByOrderByRolAscNombreCompletoAsc();
    boolean existsByUsername(String username);
}
