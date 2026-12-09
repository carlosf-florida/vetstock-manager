package es.florida.vet.integracion;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Funciones del rediseño: gestión de cuentas (editar y desactivar sin borrar),
 * indicadores del panel y propuesta para repetir un pedido.
 * Datos iniciales: admin (usuario 1), dr.garcia (2, responsable de San Roque),
 * dra.lopez (3, tiene asignado el pedido 2 pendiente de firma), aux.sanroque (4).
 */
class UsuariosYPanelIntegracionTest extends IntegracionBase {

    private static final long ADMIN = 1L;
    private static final long DR_GARCIA = 2L;
    private static final long DRA_LOPEZ = 3L;
    private static final long AUX_SAN_ROQUE = 4L;

    @Test
    @DisplayName("usuarios: solo administración los lista y edita, y nunca ve contraseñas")
    void usuariosSoloAdministracion() throws Exception {
        getJson(auxSanRoque(), "/api/usuarios").andExpect(status().isForbidden());
        putJson(drGarcia(), "/api/usuarios/" + AUX_SAN_ROQUE, Map.of("nombreCompleto", "X"))
                .andExpect(status().isForbidden());

        JsonNode lista = json(getJson(admin(), "/api/usuarios").andExpect(status().isOk()));
        assertTrue(lista.size() >= 6);
        lista.forEach(u -> assertTrue(u.get("password") == null, "la respuesta incluye la contraseña"));
        JsonNode garcia = buscar(lista, DR_GARCIA);
        assertTrue(garcia.get("responsableDeClinica").asBoolean());
        assertEquals("COL-2901", garcia.get("numeroColegiado").asText());
        assertTrue(buscar(lista, DRA_LOPEZ).get("pedidosPorFirmar").asLong() >= 1);
    }

    @Test
    @DisplayName("usuarios: se corrigen nombre y contacto con validación en el servidor")
    void editarUsuario() throws Exception {
        MockHttpSession admin = admin();
        putJson(admin, "/api/usuarios/" + DRA_LOPEZ,
                Map.of("nombreCompleto", "Dra. María López Prueba", "telefono", "600 000 000", "email", "lopez@ejemplo.test"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.nombreCompleto").value("Dra. María López Prueba"))
                .andExpect(jsonPath("$.email").value("lopez@ejemplo.test"));

        putJson(admin, "/api/usuarios/" + DRA_LOPEZ, Map.of("nombreCompleto", " ")).andExpect(status().isBadRequest());
        putJson(admin, "/api/usuarios/" + DRA_LOPEZ, Map.of("nombreCompleto", "Ok", "email", "no-es-email"))
                .andExpect(status().isBadRequest());
        putJson(admin, "/api/usuarios/9999", Map.of("nombreCompleto", "Nadie")).andExpect(status().isNotFound());

        // Se deja como estaba para el resto de pruebas
        putJson(admin, "/api/usuarios/" + DRA_LOPEZ,
                Map.of("nombreCompleto", "Dra. María López", "telefono", "652222222", "email", ""))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("desactivar: no se puede a uno mismo, al responsable ni a quien tiene pedidos por firmar")
    void reglasParaDesactivar() throws Exception {
        MockHttpSession admin = admin();
        patchJson(admin, "/api/usuarios/" + ADMIN + "/activo", Map.of("activo", false))
                .andExpect(status().isBadRequest());
        String responsable = json(patchJson(admin, "/api/usuarios/" + DR_GARCIA + "/activo", Map.of("activo", false))
                .andExpect(status().isBadRequest())).get("mensaje").asText();
        assertTrue(responsable.contains("responsable"), responsable);
        String pendientes = json(patchJson(admin, "/api/usuarios/" + DRA_LOPEZ + "/activo", Map.of("activo", false))
                .andExpect(status().isBadRequest())).get("mensaje").asText();
        assertTrue(pendientes.contains("#2"), pendientes);
        patchJson(admin, "/api/usuarios/" + AUX_SAN_ROQUE + "/activo", Map.of()).andExpect(status().isBadRequest());

        // Siguen activos: las reglas no han cambiado nada
        JsonNode lista = json(getJson(admin, "/api/usuarios"));
        assertTrue(buscar(lista, DR_GARCIA).get("activo").asBoolean());
        assertTrue(buscar(lista, DRA_LOPEZ).get("activo").asBoolean());
    }

    @Test
    @DisplayName("desactivar: la cuenta no entra, pierde su sesión abierta y se puede reactivar")
    void desactivarYReactivar() throws Exception {
        MockHttpSession abierta = auxSanRoque();
        getJson(abierta, "/api/auth/me").andExpect(status().isOk());

        MockHttpSession admin = admin();
        patchJson(admin, "/api/usuarios/" + AUX_SAN_ROQUE + "/activo", Map.of("activo", false))
                .andExpect(status().isOk()).andExpect(jsonPath("$.activo").value(false));
        try {
            mvc.perform(get("/api/auth/me").session(abierta)).andExpect(status().isUnauthorized());
            mvc.perform(post("/api/auth/login").param("username", "aux.sanroque").param("password", "aux123"))
                    .andExpect(status().isUnauthorized());
        } finally {
            patchJson(admin, "/api/usuarios/" + AUX_SAN_ROQUE + "/activo", Map.of("activo", true))
                    .andExpect(status().isOk()).andExpect(jsonPath("$.activo").value(true));
        }
        getJson(auxSanRoque(), "/api/auth/me").andExpect(status().isOk());
    }

    @Test
    @DisplayName("indicadores del panel: solo administración y con los mismos criterios que las listas")
    void indicadoresDelPanel() throws Exception {
        getJson(auxSanRoque(), "/api/dashboard/kpis").andExpect(status().isForbidden());
        JsonNode kpis = json(getJson(admin(), "/api/dashboard/kpis").andExpect(status().isOk()));
        assertEquals(72, kpis.get("horasCaducidadReserva").asInt());
        // Pedidos 2 y 3 están enviados a firma sin firmar
        assertTrue(kpis.get("porFirmar").asLong() >= 2);
        assertTrue(kpis.get("stockCritico").isArray());
        assertTrue(kpis.get("volumenPorClinica").isArray());
        // Recién enviados: no caducan en las próximas 24 h
        kpis.get("reservasPorCaducar").forEach(p -> assertTrue(p.get("id").asLong() > 3));
    }

    @Test
    @DisplayName("repetir pedido: propone las líneas ajustadas al stock de hoy sin reservar nada")
    void repetirPedido() throws Exception {
        MockHttpSession aux = auxSanRoque();
        getJson(auxMediterraneo(), "/api/pedidos/2/repetir").andExpect(status().isForbidden());
        getJson(aux, "/api/pedidos/plazo-reserva").andExpect(status().isOk()).andExpect(jsonPath("$.horas").value(72));

        // Un pedido que deja el producto 1 sin stock disponible
        int disponible = producto(1).get("stockDisponible").asInt();
        long id = crearPedido(aux, 1L, disponible);
        patchJson(aux, "/api/pedidos/" + id + "/enviar-firma", null).andExpect(status().isOk());
        int reservadoAntes = producto(1).get("stockReservado").asInt();

        JsonNode propuesta = json(getJson(aux, "/api/pedidos/" + id + "/repetir").andExpect(status().isOk()));
        JsonNode linea = propuesta.get("lineas").get(0);
        assertEquals(disponible, linea.get("cantidadOriginal").asInt());
        assertEquals(0, linea.get("cantidadPropuesta").asInt());
        assertEquals("Sin stock disponible ahora", linea.get("motivo").asText());
        assertEquals(1, propuesta.get("lineasConAviso").asInt());
        assertEquals(reservadoAntes, producto(1).get("stockReservado").asInt(), "repetir no debe reservar stock");

        // Al cancelarlo vuelve el stock y la propuesta ya es completa
        patchJson(aux, "/api/pedidos/" + id + "/cancelar", null).andExpect(status().isOk());
        JsonNode otra = json(getJson(aux, "/api/pedidos/" + id + "/repetir").andExpect(status().isOk()));
        assertEquals(disponible, otra.get("lineas").get(0).get("cantidadPropuesta").asInt());
        assertNull(otra.get("lineas").get(0).get("motivo").textValue());
    }

    private static JsonNode buscar(JsonNode lista, long id) {
        for (JsonNode u : lista) {
            if (u.get("id").asLong() == id) return u;
        }
        throw new AssertionError("No está el usuario " + id);
    }
}
