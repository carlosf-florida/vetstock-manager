package es.florida.vet.integracion;

import com.fasterxml.jackson.databind.JsonNode;
import com.lowagie.text.pdf.PdfReader;
import com.lowagie.text.pdf.parser.PdfTextExtractor;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.mock.web.MockHttpSession;

import java.math.BigDecimal;
import java.time.Year;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Factura y hoja de pedido en PDF: solo existen cuando el pedido está pagado y firmado,
 * las descarga la clínica del pedido (y administración) y no muestran logística interna.
 */
class DocumentosGeneradosIntegracionTest extends IntegracionBase {

    private String url(long id) {
        return "/api/pedidos/" + id + "/documentos-generados";
    }

    private MockHttpServletResponse descargar(MockHttpSession sesion, String ruta, int estado) throws Exception {
        return mvc.perform(get(ruta).session(sesion)).andExpect(status().is(estado)).andReturn().getResponse();
    }

    private String texto(byte[] pdf) throws Exception {
        PdfReader lector = new PdfReader(pdf);
        try {
            PdfTextExtractor extractor = new PdfTextExtractor(lector);
            StringBuilder texto = new StringBuilder();
            for (int pagina = 1; pagina <= lector.getNumberOfPages(); pagina++) {
                texto.append(extractor.getTextFromPage(pagina)).append('\n');
            }
            return texto.toString();
        } finally {
            lector.close();
        }
    }

    @Test
    @DisplayName("factura y hoja de pedido: aparecen al quedar pagado y firmado, con los importes del servidor")
    void facturaYHojaDePedido() throws Exception {
        MockHttpSession aux = auxSanRoque();
        MockHttpSession garcia = drGarcia();

        long id = crearPedido(aux, 1, 3);
        patchJson(aux, "/api/pedidos/" + id + "/enviar-firma", null).andExpect(status().isOk());

        // Firmado pero sin pagar: todavía no hay documentos
        patchJson(garcia, "/api/pedidos/" + id + "/firmar", firmaDibujo()).andExpect(status().isOk());
        assertEquals(0, json(getJson(aux, url(id)).andExpect(status().isOk())).size());
        descargar(aux, url(id) + "/factura", 400);

        // Pago confirmado: ya hay factura y hoja de pedido
        JsonNode pago = json(postJson(aux, "/api/pagos/" + id + "/iniciar", "{}").andExpect(status().isCreated()));
        String total = pago.get("importe").asText();
        notificarPago(pago.get("referencia").asText(), total, "EUR", "CONFIRMADO").andExpect(status().isOk());

        JsonNode documentos = json(getJson(aux, url(id)).andExpect(status().isOk()));
        assertEquals(2, documentos.size());
        assertEquals("FACTURA", documentos.get(0).get("tipo").asText());
        assertEquals("PEDIDO", documentos.get(1).get("tipo").asText());

        String numero = "F-%d-%06d".formatted(Year.now().getValue(), id);
        MockHttpServletResponse factura = descargar(aux, url(id) + "/factura", 200);
        assertEquals("application/pdf", factura.getContentType());
        assertTrue(factura.getHeader("Content-Disposition").contains("factura-" + numero + ".pdf"));
        byte[] bytes = factura.getContentAsByteArray();
        assertEquals("%PDF-", new String(bytes, 0, 5));
        String contenido = texto(bytes);
        String totalEnEuros = new BigDecimal(total).setScale(2).toPlainString().replace('.', ',');
        assertTrue(contenido.contains(numero), contenido);
        assertTrue(contenido.contains("Clínica Veterinaria San Roque"), contenido);
        assertTrue(contenido.contains(totalEnEuros), "el total " + totalEnEuros + " no aparece en:\n" + contenido);
        assertTrue(contenido.contains("IVA 4 %"), contenido);

        String hoja = texto(descargar(garcia, url(id) + "/pedido", 200).getContentAsByteArray());
        assertTrue(hoja.contains("Pedido #" + id), hoja);
        assertTrue(hoja.contains("Firmado por"), hoja);
        assertTrue(hoja.contains(totalEnEuros), hoja);
        // La clínica no ve la logística interna
        assertFalse(hoja.contains("Regional") || hoja.contains("Palet") || hoja.contains("Bulto"), hoja);

        // Administración también; otra clínica no; un tipo inventado no existe
        descargar(admin(), url(id) + "/factura", 200);
        getJson(auxMediterraneo(), url(id)).andExpect(status().isForbidden());
        descargar(auxMediterraneo(), url(id) + "/factura", 403);
        descargar(aux, url(id) + "/albaran", 404);
    }

    @Test
    @DisplayName("un pedido pagado sin firma no tiene factura")
    void pagadoSinFirmaNoTieneDocumentos() throws Exception {
        MockHttpSession aux = auxSanRoque();
        long id = crearPedido(aux, 2, 1);
        patchJson(aux, "/api/pedidos/" + id + "/enviar-firma", null).andExpect(status().isOk());
        JsonNode pago = json(postJson(aux, "/api/pagos/" + id + "/iniciar", "{}").andExpect(status().isCreated()));
        notificarPago(pago.get("referencia").asText(), pago.get("importe").asText(), "EUR", "CONFIRMADO")
                .andExpect(status().isOk());

        assertEquals(0, json(getJson(aux, url(id)).andExpect(status().isOk())).size());
        descargar(aux, url(id) + "/pedido", 400);
    }
}
