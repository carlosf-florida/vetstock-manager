package es.florida.vet.dto;

/**
 * Perfil del usuario con sesión iniciada. clinicaActiva es null para administración; para un
 * cliente, false si administración ha desactivado su clínica (no puede crear ni enviar pedidos).
 */
public record UsuarioResponse(Long id, String username, String nombreCompleto, String rol,
                              Long clinicaId, String clinicaNombre, Boolean clinicaActiva) {
}
