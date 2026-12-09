package es.florida.vet.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Datos que administración puede corregir de una cuenta. El usuario, el rol, la clínica y el
 * número de colegiado no se cambian aquí: identifican a la persona en pedidos y firmas ya hechos.
 * Teléfono y email solo se guardan en veterinarios.
 */
public record UsuarioEdicionRequest(
        @NotBlank(message = "El nombre es obligatorio")
        @Size(max = 100, message = "El nombre admite como máximo 100 caracteres")
        String nombreCompleto,
        @Pattern(regexp = "^$|^[+0-9 ()-]{6,20}$", message = "El teléfono no es válido")
        String telefono,
        @Email(message = "El email no es válido")
        @Size(max = 120, message = "El email admite como máximo 120 caracteres")
        String email) {
}
