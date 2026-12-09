package es.florida.vet.controller;

import es.florida.vet.dto.UsuarioAdminResponse;
import es.florida.vet.dto.UsuarioEdicionRequest;
import es.florida.vet.exception.ReglaNegocioException;
import es.florida.vet.service.UsuarioService;
import jakarta.validation.Valid;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/** Cuentas de usuario (solo ADMIN, ver SecurityConfig). */
@RestController
@RequestMapping("/api/usuarios")
public class UsuarioController {

    private final UsuarioService usuarioService;

    public UsuarioController(UsuarioService usuarioService) {
        this.usuarioService = usuarioService;
    }

    @GetMapping
    public List<UsuarioAdminResponse> listar() {
        return usuarioService.listar();
    }

    @PutMapping("/{id}")
    public UsuarioAdminResponse editar(@PathVariable Long id, @Valid @RequestBody UsuarioEdicionRequest datos) {
        return usuarioService.editar(id, datos);
    }

    /** Cuerpo: {"activo": true|false}. Desactivar no borra nada. */
    @PatchMapping("/{id}/activo")
    public UsuarioAdminResponse cambiarActivo(@PathVariable Long id, @RequestBody Map<String, Boolean> cuerpo,
                                              Authentication auth) {
        Boolean activo = cuerpo == null ? null : cuerpo.get("activo");
        if (activo == null) {
            throw new ReglaNegocioException("Indica si la cuenta queda activa o no");
        }
        return usuarioService.cambiarActivo(id, activo, auth.getName());
    }
}
