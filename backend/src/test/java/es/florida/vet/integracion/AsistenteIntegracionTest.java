package es.florida.vet.integracion;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Asistente VetStock: cada rol ve sus preguntas, las respuestas salen de los datos reales y una
 * clínica nunca ve pedidos de otra ni la logística interna.
 */
class AsistenteIntegracionTest extends IntegracionBase {

    private List<String> preguntas(MockHttpSession sesion) throws Exception {
        List<String> ids = new ArrayList<>();
        json(getJson(sesion, "/api/asistente/preguntas").andExpect(status().isOk())).forEach(p -> ids.add(p.get("id").asText()));
        return ids;
    }

    private JsonNode respuesta(MockHttpSession sesion, String pregunta) throws Exception {
        return json(getJson(sesion, "/api/asistente/respuestas/" + pregunta).andExpect(status().isOk()));
    }

    /** Títulos de los elementos de la respuesta ("Pedido #12", …). */
    private List<String> titulos(JsonNode respuesta) {
        List<String> t = new ArrayList<>();
        respuesta.get("elementos").forEach(e -> t.add(e.get("titulo").asText()));
        return t;
    }

    private long pedidoEnviadoAFirma(MockHttpSession aux, long productoId) throws Exception {
        long id = crearPedido(aux, productoId, 1);
        patchJson(aux, "/api/pedidos/" + id + "/enviar-firma", null).andExpect(status().isOk());
        return id;
    }

    @Test
    @DisplayName("cada rol ve solo sus preguntas; las de otro rol responden 404 y sin sesión 401")
    void preguntasPorRol() throws Exception {
        List<String> aux = preguntas(auxSanRoque());
        assertTrue(aux.contains("FIRMA_CLINICA") && aux.contains("POR_QUE_NO_AVANZA") && aux.contains("GUIA_CICLO")
                && aux.contains("ESTADO_CLINICA"), aux.toString());
        assertFalse(aux.contains("MI_FIRMA") || aux.contains("LISTOS_PREPARAR") || aux.contains("PALETS_LISTOS"), aux.toString());

        List<String> vet = preguntas(drGarcia());
        assertTrue(vet.contains("MI_FIRMA"), vet.toString());
        assertFalse(vet.contains("FIRMA_CLINICA") || vet.contains("STOCK_CRITICO"), vet.toString());

        List<String> admin = preguntas(admin());
        assertTrue(admin.contains("LISTOS_PREPARAR") && admin.contains("ODOO_PENDIENTES") && admin.contains("RESERVAS"), admin.toString());
        assertFalse(admin.contains("PAGO_CLINICA") || admin.contains("MI_FIRMA") || admin.contains("ESTADO_CLINICA"), admin.toString());

        getJson(auxSanRoque(), "/api/asistente/respuestas/LISTOS_PREPARAR").andExpect(status().isNotFound());
        getJson(auxSanRoque(), "/api/asistente/respuestas/PALETS_LISTOS").andExpect(status().isNotFound());
        getJson(admin(), "/api/asistente/respuestas/MI_FIRMA").andExpect(status().isNotFound());
        getJson(admin(), "/api/asistente/respuestas/NO_EXISTE").andExpect(status().isNotFound());
        mvc.perform(get("/api/asistente/preguntas")).andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("las respuestas usan datos reales y una clínica no ve pedidos de otra")
    void respuestasConDatosYAislamiento() throws Exception {
        MockHttpSession auxSanRoque = auxSanRoque();
        long nuestro = pedidoEnviadoAFirma(auxSanRoque, 5);
        long ajeno = pedidoEnviadoAFirma(auxMediterraneo(), 5);
        String nuestroT = "Pedido #" + nuestro;
        String ajenoT = "Pedido #" + ajeno;

        JsonNode firma = respuesta(auxSanRoque, "FIRMA_CLINICA");
        assertTrue(titulos(firma).contains(nuestroT), firma.toString());
        assertFalse(titulos(firma).contains(ajenoT), firma.toString());

        // Qué falta en cada pedido parado: firma y pago
        JsonNode parado = respuesta(auxSanRoque, "POR_QUE_NO_AVANZA");
        String detalle = null;
        for (JsonNode e : parado.get("elementos")) {
            if (e.get("titulo").asText().equals(nuestroT)) detalle = e.get("detalle").asText();
        }
        assertTrue(detalle != null && detalle.contains("firma") && detalle.contains("pago"), parado.toString());
        assertTrue(parado.get("elementos").get(0).get("enlace").asText().startsWith("/pedidos/"), parado.toString());

        // La firma pendiente es del veterinario asignado (San Roque), no de otro
        assertTrue(titulos(respuesta(drGarcia(), "MI_FIRMA")).contains(nuestroT));
        assertFalse(titulos(respuesta(drMartin(), "MI_FIRMA")).contains(nuestroT));

        // Administración también tiene respuesta para las reservas (de todas las clínicas)
        assertFalse(respuesta(admin(), "RESERVAS").get("resumen").asText().isBlank());

        // Pagado sin firma → aparece en «pagados sin firma válida» de administración
        JsonNode pago = json(postJson(auxSanRoque, "/api/pagos/" + nuestro + "/iniciar", "{}").andExpect(status().isCreated()));
        notificarPago(pago.get("referencia").asText(), pago.get("importe").asText(), "EUR", "CONFIRMADO").andExpect(status().isOk());
        JsonNode sinFirma = respuesta(admin(), "PAGADOS_SIN_FIRMA");
        assertTrue(titulos(sinFirma).contains(nuestroT), sinFirma.toString());
        assertTrue(sinFirma.toString().contains("/admin/pedidos/" + nuestro));

        // Firmado y pagado → listo para preparar, y la clínica deja de verlo como parado
        patchJson(drGarcia(), "/api/pedidos/" + nuestro + "/firmar", firmaDibujo()).andExpect(status().isOk());
        assertTrue(titulos(respuesta(admin(), "LISTOS_PREPARAR")).contains(nuestroT));
        assertFalse(titulos(respuesta(auxSanRoque, "POR_QUE_NO_AVANZA")).contains(nuestroT));

        // Ninguna respuesta de clínica menciona la logística interna ni enlaza al panel de administración
        for (String id : preguntas(auxSanRoque)) {
            String texto = respuesta(auxSanRoque, id).toString().toLowerCase();
            assertFalse(texto.contains("palet") || texto.contains("bulto") || texto.contains("/admin/"), id + ": " + texto);
        }
    }
}
