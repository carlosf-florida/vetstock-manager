package es.florida.vet.integracion;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Edición y desactivación de clínicas desde administración.
 * Desactivar no borra nada: bloquea pedidos nuevos, pero la clínica sigue entrando y viendo su historial.
 */
class ClinicasIntegracionTest extends IntegracionBase {

    private long idClinica(String nombre) throws Exception {
        for (JsonNode c : json(getJson(admin(), "/api/clinicas").andExpect(status().isOk()))) {
            if (c.get("nombre").asText().equals(nombre)) {
                return c.get("id").asLong();
            }
        }
        throw new AssertionError("No existe la clínica " + nombre);
    }

    @Test
    @DisplayName("Solo administración edita o desactiva una clínica")
    void soloAdministracion() throws Exception {
        long id = idClinica("Clínica Veterinaria San Roque");
        putJson(auxSanRoque(), "/api/clinicas/" + id,
                Map.of("nombre", "Otra", "direccion", "", "telefono", "")).andExpect(status().isForbidden());
        patchJson(drGarcia(), "/api/clinicas/" + id + "/activa", Map.of("activa", false))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Editar cambia los datos, mantiene el nombre único y valida las longitudes")
    void editarClinica() throws Exception {
        MockHttpSession admin = admin();
        long mediterraneo = idClinica("Hospital Veterinario Mediterráneo");

        JsonNode editada = json(putJson(admin, "/api/clinicas/" + mediterraneo,
                Map.of("nombre", "  Hospital Veterinario Mediterráneo Sur ", "direccion", "Av. del Puerto 5, Valencia",
                        "telefono", " "))
                .andExpect(status().isOk()));
        assertEquals("Hospital Veterinario Mediterráneo Sur", editada.get("nombre").asText(), "quita los espacios");
        assertEquals("Av. del Puerto 5, Valencia", editada.get("direccion").asText());
        assertTrue(editada.get("telefono").isNull(), "un teléfono vacío se guarda como vacío, no como espacios");
        assertTrue(editada.get("activa").asBoolean(), "editar no cambia si está activa");

        // Puede guardar su propio nombre otra vez, pero no el de otra clínica (sin distinguir mayúsculas)
        putJson(admin, "/api/clinicas/" + mediterraneo, Map.of("nombre", "Hospital Veterinario Mediterráneo Sur"))
                .andExpect(status().isOk());
        putJson(admin, "/api/clinicas/" + mediterraneo, Map.of("nombre", "clínica veterinaria san roque"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje").value("Ya existe una clínica con ese nombre"));

        putJson(admin, "/api/clinicas/" + mediterraneo, Map.of("nombre", " ")).andExpect(status().isBadRequest());
        putJson(admin, "/api/clinicas/" + mediterraneo, Map.of("nombre", "x".repeat(101))).andExpect(status().isBadRequest());
        putJson(admin, "/api/clinicas/" + mediterraneo, Map.of("nombre", "Válida", "telefono", "9".repeat(21)))
                .andExpect(status().isBadRequest());
        putJson(admin, "/api/clinicas/999999", Map.of("nombre", "Nadie")).andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Una clínica desactivada no crea ni envía pedidos, pero entra y ve su historial; al reactivarla vuelve a poder")
    void desactivarYReactivar() throws Exception {
        MockHttpSession admin = admin();
        MockHttpSession aux = auxSanRoque();
        long sanRoque = idClinica("Clínica Veterinaria San Roque");
        long borrador = crearPedido(aux, 1L, 1);   // creado mientras estaba activa

        patchJson(admin, "/api/clinicas/" + sanRoque + "/activa", Map.of()).andExpect(status().isBadRequest());
        JsonNode desactivada = json(patchJson(admin, "/api/clinicas/" + sanRoque + "/activa", Map.of("activa", false))
                .andExpect(status().isOk()));
        assertFalse(desactivada.get("activa").asBoolean());

        // Sigue entrando y viendo sus pedidos
        MockHttpSession auxDeNuevo = auxSanRoque();
        getJson(auxDeNuevo, "/api/pedidos").andExpect(status().isOk());
        getJson(auxDeNuevo, "/api/pedidos/" + borrador).andExpect(status().isOk());
        // Su perfil lo indica, para que la web avise antes de intentar enviar nada
        getJson(auxDeNuevo, "/api/auth/me").andExpect(jsonPath("$.clinicaActiva").value(false));
        getJson(admin, "/api/auth/me").andExpect(jsonPath("$.clinicaActiva").doesNotExist());
        // Y el Asistente se lo explica
        getJson(auxDeNuevo, "/api/asistente/respuestas/ESTADO_CLINICA")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.resumen", containsString("ha desactivado")))
                .andExpect(jsonPath("$.elementos.length()").value(3));

        int reservadoAntes = producto(1L).get("stockReservado").asInt();

        // Pero no crea pedidos nuevos ni envía a firma el borrador (tampoco administración en su nombre)
        postJson(auxDeNuevo, "/api/pedidos", "{\"lineas\":[{\"productoId\":1,\"cantidad\":1}]}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje", containsString("desactivada")));
        patchJson(auxDeNuevo, "/api/pedidos/" + borrador + "/enviar-firma", null)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensaje", containsString("desactivada")));
        patchJson(admin, "/api/pedidos/" + borrador + "/enviar-firma", null).andExpect(status().isBadRequest());
        assertEquals(reservadoAntes, producto(1L).get("stockReservado").asInt(),
                "el envío rechazado no deja nada reservado");

        // Reactivada, el mismo borrador ya se puede enviar
        patchJson(admin, "/api/clinicas/" + sanRoque + "/activa", Map.of("activa", true)).andExpect(status().isOk());
        getJson(auxDeNuevo, "/api/auth/me").andExpect(jsonPath("$.clinicaActiva").value(true));
        getJson(auxDeNuevo, "/api/asistente/respuestas/ESTADO_CLINICA")
                .andExpect(jsonPath("$.resumen", containsString("está activa")));
        patchJson(auxDeNuevo, "/api/pedidos/" + borrador + "/enviar-firma", null)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.estado").value("PENDIENTE_FIRMA"));
    }
}
