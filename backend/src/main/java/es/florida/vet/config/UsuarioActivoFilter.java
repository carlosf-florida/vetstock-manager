package es.florida.vet.config;

import es.florida.vet.repository.UsuarioRepository;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;

/**
 * Si administración desactiva una cuenta mientras su sesión sigue abierta, la siguiente
 * petición de esa sesión se rechaza con 401 y la sesión se cierra. Sin este filtro la
 * persona seguiría dentro hasta que caducara su sesión.
 */
public class UsuarioActivoFilter extends OncePerRequestFilter {

    private final UsuarioRepository usuarioRepository;

    public UsuarioActivoFilter(UsuarioRepository usuarioRepository) {
        this.usuarioRepository = usuarioRepository;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var autenticacion = SecurityContextHolder.getContext().getAuthentication();
        if (autenticacion != null && autenticacion.isAuthenticated()
                && !(autenticacion instanceof AnonymousAuthenticationToken)) {
            boolean activo = usuarioRepository.findByUsername(autenticacion.getName())
                    .map(u -> u.isActivo()).orElse(false);
            if (!activo) {
                SecurityContextHolder.clearContext();
                var sesion = request.getSession(false);
                if (sesion != null) sesion.invalidate();
                response.setStatus(401);
                response.setCharacterEncoding("UTF-8");
                response.setContentType("application/json");
                response.getWriter().write("{\"estado\":401,\"mensaje\":\"Tu cuenta está desactivada. Contacta con la distribuidora\"}");
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
