package es.florida.vet.odoo;

import es.florida.vet.entity.Pedido;
import es.florida.vet.repository.PedidoRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Reintento de los pedidos «pendientes de sincronizar» con Odoo.
 *
 * Un pedido queda pendiente cuando cambia (pago, firma, logística) y se borra la marca
 * solo cuando Odoo confirma el envío. Si Odoo estaba caído, o la aplicación se paró con
 * envíos en cola, esta revisión periódica los vuelve a mandar. Administración también
 * puede lanzarla a mano desde el panel de Odoo.
 *
 * Está en una clase aparte para que cada envío pase por el proxy transaccional de
 * OdooSincronizacionService (transacción propia y bloqueo del pedido).
 */
@Service
public class OdooReintentoService {

    private static final Logger log = LoggerFactory.getLogger(OdooReintentoService.class);

    private final OdooSincronizacionService odoo;
    private final PedidoRepository pedidoRepository;

    public OdooReintentoService(OdooSincronizacionService odoo, PedidoRepository pedidoRepository) {
        this.odoo = odoo;
        this.pedidoRepository = pedidoRepository;
    }

    @Scheduled(fixedDelayString = "${vetstock.odoo.reintento-ms:300000}",
               initialDelayString = "${vetstock.odoo.reintento-ms:300000}")
    public void revisarPeriodicamente() {
        Map<String, Object> resumen = reintentarPendientes();
        if (((Integer) resumen.get("revisados")) > 0) {
            log.info("Reintento Odoo: {}", resumen);
        }
    }

    /** Reenvía hasta 20 pedidos pendientes (los más antiguos) y devuelve un resumen. */
    public Map<String, Object> reintentarPendientes() {
        List<Long> ids = pedidoRepository.findTop20ByOdooSincronizacionPendienteTrueAndFechaPagoIsNotNullOrderByIdAsc()
                .stream().map(Pedido::getId).toList();
        int enviados = 0;
        int fallidos = 0;
        for (Long id : ids) {
            try {
                Map<String, Object> r = odoo.enviarPedido(id);
                if (Boolean.TRUE.equals(r.get("exito"))) enviados++; else fallidos++;
            } catch (RuntimeException e) {
                // Un pedido con problemas no detiene el resto; el fallo ya queda en odoo_log
                fallidos++;
                log.warn("Reintento Odoo del pedido {} no completado: {}", id, e.getMessage());
            }
        }
        Map<String, Object> resumen = new LinkedHashMap<>();
        resumen.put("revisados", ids.size());
        resumen.put("enviados", enviados);
        resumen.put("fallidos", fallidos);
        resumen.put("pendientes", pedidoRepository.countByOdooSincronizacionPendienteTrueAndFechaPagoIsNotNull());
        return resumen;
    }
}
