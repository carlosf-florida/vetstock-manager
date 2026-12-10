package es.florida.vet.repository;

import es.florida.vet.entity.Pedido;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PedidoRepository extends JpaRepository<Pedido, Long> {

    List<Pedido> findAllByOrderByFechaCreacionDesc();

    List<Pedido> findByClinicaIdOrderByFechaCreacionDesc(Long clinicaId);

    List<Pedido> findByEstadoOrderByFechaCreacionDesc(es.florida.vet.enums.EstadoPedido estado);

    List<Pedido> findByClinicaIdAndEstadoOrderByFechaCreacionDesc(Long clinicaId, es.florida.vet.enums.EstadoPedido estado);

    long countByEstado(es.florida.vet.enums.EstadoPedido estado);

    /** Pedidos asignados a un veterinario en ciertos estados (para no desactivar a quien tiene firmas pendientes). */
    List<Pedido> findByVeterinarioIdAndEstadoIn(Long veterinarioId, java.util.Collection<es.florida.vet.enums.EstadoPedido> estados);

    /** Pedidos pagados que aún no se han podido enviar a Odoo, los más antiguos primero. */
    List<Pedido> findTop20ByOdooSincronizacionPendienteTrueAndFechaPagoIsNotNullOrderByIdAsc();

    long countByOdooSincronizacionPendienteTrueAndFechaPagoIsNotNull();

    /*
     * Resultado de un envío a Odoo. Son UPDATE directos que NO suben la versión del pedido:
     * es información técnica del ERP, no un cambio del pedido, y así el hilo de Odoo no
     * provoca un 409 a quien esté firmando o preparando el mismo pedido a la vez.
     */
    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("update Pedido p set p.odooId = :odooId, p.odooEnviado = :fecha, "
            + "p.odooSincronizacionPendiente = false, p.odooUltimoError = null where p.id = :id")
    int marcarEnviadoAOdoo(@org.springframework.data.repository.query.Param("id") Long id,
                           @org.springframework.data.repository.query.Param("odooId") Integer odooId,
                           @org.springframework.data.repository.query.Param("fecha") java.time.LocalDateTime fecha);

    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("update Pedido p set p.odooSincronizacionPendiente = true, "
            + "p.odooUltimoError = :error where p.id = :id")
    int marcarFalloOdoo(@org.springframework.data.repository.query.Param("id") Long id,
                        @org.springframework.data.repository.query.Param("error") String error);

    /** Pedidos con reserva y sin pago enviados a firma antes de la fecha límite (caducidad). */
    List<Pedido> findByEstadoInAndFechaPagoIsNullAndFechaEnvioFirmaBefore(
            java.util.Collection<es.florida.vet.enums.EstadoPedido> estados, java.time.LocalDateTime limite);
}
