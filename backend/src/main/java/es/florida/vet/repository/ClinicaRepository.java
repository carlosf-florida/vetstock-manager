package es.florida.vet.repository;

import java.util.Optional;
import es.florida.vet.entity.Clinica;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ClinicaRepository extends JpaRepository<Clinica, Long> {

    Optional<Clinica> findByIdentificadorFiscal(String identificadorFiscal);

    Optional<Clinica> findFirstByNombreIgnoreCase(String nombre);

    /** Guarda solo el vínculo con Odoo, sin pisar otros datos de la clínica editados a la vez. */
    @org.springframework.transaction.annotation.Transactional
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query(
            "UPDATE Clinica c SET c.odooId = :odooId, c.odooSincronizado = :fecha WHERE c.id = :id")
    int marcarSincronizadoOdoo(@org.springframework.data.repository.query.Param("id") Long id,
                               @org.springframework.data.repository.query.Param("odooId") Integer odooId,
                               @org.springframework.data.repository.query.Param("fecha") java.time.LocalDateTime fecha);
}
