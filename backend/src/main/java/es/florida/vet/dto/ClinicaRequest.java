package es.florida.vet.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Alta y edición de una clínica. Los límites son los de la tabla clinicas. */
public record ClinicaRequest(@NotBlank @Size(max = 100) String nombre,
                             @Size(max = 150) String direccion,
                             @Size(max = 20) String telefono) {
}
