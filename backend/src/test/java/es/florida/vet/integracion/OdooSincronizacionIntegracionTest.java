package es.florida.vet.integracion;

import com.fasterxml.jackson.databind.JsonNode;
import es.florida.vet.entity.OdooLog;
import es.florida.vet.entity.Pedido;
import es.florida.vet.odoo.OdooConnector;
import es.florida.vet.odoo.OdooReintentoService;
import es.florida.vet.repository.OdooLogRepository;
import es.florida.vet.repository.PedidoRepository;
import es.florida.vet.service.PedidoActualizadoEvent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Envío de pedidos a Odoo en segundo plano: sale después del commit, en el hilo «odoo-»,
 * no sale si la transacción se deshace, y un fallo deja el pedido pendiente hasta el reintento.
 * Se usa el adaptador SIMULADO; los fallos de Odoo se provocan con un spy del conector.
 */
class OdooSincronizacionIntegracionTest extends IntegracionBase {

    @MockitoSpyBean private OdooConnector odoo;
    @Autowired private PedidoRepository pedidos;
    @Autowired private OdooLogRepository odooLog;
    @Autowired private OdooReintentoService reintento;
    @Autowired private ApplicationEventPublisher eventos;
    @Autowired private PlatformTransactionManager transacciones;

    /** Envíos de pedidos vistos por el conector: referencia y nombre del hilo. */
    private final Queue<String[]> envios = new ConcurrentLinkedQueue<>();
    private final AtomicBoolean odooCaido = new AtomicBoolean(false);

    @BeforeEach
    void prepararConector() {
        envios.clear();
        odooCaido.set(false);
        doAnswer(inv -> {
            OdooConnector.FichaPedido ficha = inv.getArgument(0);
            envios.add(new String[] { ficha.referencia(), Thread.currentThread().getName() });
            return odooCaido.get() ? OdooConnector.Resultado.fallo("Odoo no responde") : inv.callRealMethod();
        }).when(odoo).crearPedido(any());
    }

    /** Espera (máximo 5 s) a que el conector reciba el pedido y devuelve el hilo que lo envió. */
    private String esperarEnvio(long pedidoId) throws InterruptedException {
        for (int i = 0; i < 50; i++) {
            for (String[] e : envios) if (("VSM-" + pedidoId).equals(e[0])) return e[1];
            Thread.sleep(100);
        }
        return null;
    }

    /** Marca el pedido como pagado y pendiente y publica el evento dentro de la misma transacción. */
    private void pagarYPublicar(long pedidoId, boolean deshacer) {
        new TransactionTemplate(transacciones).executeWithoutResult(estado -> {
            Pedido p = pedidos.findById(pedidoId).orElseThrow();
            p.setFechaPago(LocalDateTime.now());
            p.setOdooSincronizacionPendiente(true);
            p.setOdooUltimoError(null);
            pedidos.save(p);
            eventos.publishEvent(new PedidoActualizadoEvent(pedidoId));
            if (deshacer) estado.setRollbackOnly();
        });
    }

    /** Espera (máximo 5 s) a que el hilo de Odoo deje el pedido en el estado esperado. */
    private Pedido esperar(long pedidoId, java.util.function.Predicate<Pedido> condicion) throws InterruptedException {
        Pedido p = pedidos.findById(pedidoId).orElseThrow();
        for (int i = 0; i < 50 && !condicion.test(p); i++) {
            Thread.sleep(100);
            p = pedidos.findById(pedidoId).orElseThrow();
        }
        return p;
    }

    /** Cabecera que manda HttpURLConnection en Android; la app no envía Origin ni cookies de navegador. */
    private static final String AGENTE_ANDROID = "Dalvik/2.1.0 (Linux; U; Android 14; Pixel 7 Build/UQ1A)";

    @Test
    void unPedidoPagadoFirmadoDesdeLaAppAndroidSeSincronizaConOdoo() throws Exception {
        // La clínica crea el pedido y lo paga (web)
        var aux = auxSanRoque();
        long id = crearPedido(aux, 1, 2);
        patchJson(aux, "/api/pedidos/" + id + "/enviar-firma", null).andExpect(status().isOk());
        JsonNode pago = json(postJson(aux, "/api/pagos/" + id + "/iniciar", "{}").andExpect(status().isCreated()));
        notificarPago(pago.get("referencia").asText(), pago.get("importe").asText(), "EUR", "CONFIRMADO").andExpect(status().isOk());
        assertNotNull(esperarEnvio(id), "el pago confirmado debe llegar a Odoo");
        envios.clear();

        // El veterinario entra y firma como lo hace la app Android: login por formulario y firma en JSON
        MockHttpSession movil = (MockHttpSession) mvc.perform(post("/api/auth/login")
                        .header("User-Agent", AGENTE_ANDROID)
                        .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                        .param("username", "dr.garcia").param("password", "vet123"))
                .andExpect(status().isOk()).andReturn().getRequest().getSession(false);
        mvc.perform(patch("/api/pedidos/" + id + "/firmar").session(movil)
                        .header("User-Agent", AGENTE_ANDROID)
                        .accept(MediaType.APPLICATION_JSON)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(firmaDibujo()))
                .andExpect(status().isOk());

        // Mismo flujo que en la web: queda listo para preparar y la firma se envía a Odoo tras el commit
        assertTrue(json(getJson(aux, "/api/pedidos/" + id)).get("estado").asText().equals("LISTO_PREPARAR"));
        String hilo = esperarEnvio(id);
        assertNotNull(hilo, "la firma hecha desde la app no llegó a Odoo");
        assertTrue(hilo.startsWith("odoo-"), hilo);
        Pedido p = esperar(id, x -> !x.isOdooSincronizacionPendiente());
        assertFalse(p.isOdooSincronizacionPendiente());
    }

    @Test
    void elPedidoSeEnviaDespuesDelCommitEnUnHiloAparte() throws Exception {
        pagarYPublicar(2L, false);

        String hilo = esperarEnvio(2L);
        assertNotNull(hilo, "el pedido no llegó a Odoo");
        assertTrue(hilo.startsWith("odoo-"), "el envío debe ir en el hilo de Odoo, no en el de la petición: " + hilo);
        Pedido p = esperar(2L, x -> !x.isOdooSincronizacionPendiente());
        assertFalse(p.isOdooSincronizacionPendiente(), "tras el envío correcto deja de estar pendiente");
        assertNotNull(p.getOdooId());
        assertNotNull(p.getOdooEnviado());
    }

    @Test
    void siLaTransaccionSeDeshaceNoSeEnviaNada() throws Exception {
        pagarYPublicar(1L, true);

        Thread.sleep(1500);
        assertTrue(envios.stream().noneMatch(e -> "VSM-1".equals(e[0])), "no debe enviarse un cambio deshecho");
        assertNull(pedidos.findById(1L).orElseThrow().getFechaPago(), "el pago de prueba se ha deshecho");
    }

    @Test
    void unFalloDeOdooDejaElPedidoPendienteYElReintentoLoResuelve() throws Exception {
        odooCaido.set(true);

        pagarYPublicar(3L, false);
        assertNotNull(esperarEnvio(3L), "el pedido no llegó a Odoo");
        Pedido conFallo = esperar(3L, x -> x.getOdooUltimoError() != null);
        assertTrue(conFallo.isOdooSincronizacionPendiente(), "sigue pendiente de sincronizar");
        assertNotNull(conFallo.getOdooUltimoError());
        assertTrue(conFallo.getOdooUltimoError().contains("Odoo no responde"));
        assertTrue(odooLog.findTop50ByOrderByIdDesc().stream()
                .anyMatch((OdooLog l) -> "3".equals(l.getReferencia()) && !l.isExito()), "el fallo queda en odoo_log");

        // Odoo vuelve: el reintento lo envía y quita la marca
        odooCaido.set(false);
        Map<String, Object> resumen = reintento.reintentarPendientes();
        assertTrue((Integer) resumen.get("enviados") >= 1, "resumen: " + resumen);
        Pedido resuelto = pedidos.findById(3L).orElseThrow();
        assertFalse(resuelto.isOdooSincronizacionPendiente());
        assertNull(resuelto.getOdooUltimoError());
        assertNotNull(resuelto.getOdooId());
    }

    @Test
    void soloAdministracionPuedeLanzarElReintento() throws Exception {
        mvc.perform(post("/api/odoo/pedidos/reintentar-pendientes").session(auxSanRoque()))
                .andExpect(status().isForbidden());
        JsonNode r = json(mvc.perform(post("/api/odoo/pedidos/reintentar-pendientes").session(admin()))
                .andExpect(status().isOk()));
        assertTrue(r.has("revisados") && r.has("enviados") && r.has("fallidos") && r.has("pendientes"), r.toString());
    }
}
