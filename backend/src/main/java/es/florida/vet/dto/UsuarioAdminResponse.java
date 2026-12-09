package es.florida.vet.dto;

/**
 * Cuenta de usuario tal como la ve administración en la pantalla de usuarios.
 * Nunca incluye la contraseña (ni su hash).
 */
public record UsuarioAdminResponse(Long id, String username, String nombreCompleto, String rol, boolean activo,
                                   Long clinicaId, String clinicaNombre, String numeroColegiado,
                                   String telefono, String email, boolean responsableDeClinica,
                                   long pedidosPorFirmar) {
}
