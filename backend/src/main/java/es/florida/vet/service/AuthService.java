package es.florida.vet.service;

import es.florida.vet.dto.UsuarioResponse;
import es.florida.vet.entity.Auxiliar;
import es.florida.vet.entity.Clinica;
import es.florida.vet.entity.Usuario;
import es.florida.vet.entity.Veterinario;
import es.florida.vet.exception.RecursoNoEncontradoException;
import es.florida.vet.repository.AuxiliarRepository;
import es.florida.vet.repository.UsuarioRepository;
import es.florida.vet.repository.VeterinarioRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;


@Service
public class AuthService {

    private final UsuarioRepository usuarioRepository;
    private final VeterinarioRepository veterinarioRepository;
    private final AuxiliarRepository auxiliarRepository;

    public AuthService(UsuarioRepository usuarioRepository,
                       VeterinarioRepository veterinarioRepository,
                       AuxiliarRepository auxiliarRepository) {
        this.usuarioRepository = usuarioRepository;
        this.veterinarioRepository = veterinarioRepository;
        this.auxiliarRepository = auxiliarRepository;
    }

    /** Datos del usuario con la sesión iniciada, incluida su clínica si es cliente. */
    @Transactional(readOnly = true)
    public UsuarioResponse perfil(String username) {
        Usuario usuario = usuarioRepository.findByUsername(username)
                .orElseThrow(() -> new RecursoNoEncontradoException("El usuario no existe"));

        Clinica clinica = veterinarioRepository.findByUsuarioUsername(username).map(Veterinario::getClinica)
                .or(() -> auxiliarRepository.findByUsuarioUsername(username).map(Auxiliar::getClinica))
                .orElse(null);
        return new UsuarioResponse(usuario.getId(), usuario.getUsername(),
                usuario.getNombreCompleto(), usuario.getRol().name(),
                clinica == null ? null : clinica.getId(),
                clinica == null ? null : clinica.getNombre(),
                clinica == null ? null : clinica.isActiva());
    }
}
