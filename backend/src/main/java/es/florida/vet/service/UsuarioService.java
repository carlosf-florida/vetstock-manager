package es.florida.vet.service;

import es.florida.vet.dto.UsuarioAdminResponse;
import es.florida.vet.dto.UsuarioEdicionRequest;
import es.florida.vet.entity.Auxiliar;
import es.florida.vet.entity.Pedido;
import es.florida.vet.entity.Usuario;
import es.florida.vet.entity.Veterinario;
import es.florida.vet.enums.EstadoPedido;
import es.florida.vet.enums.Rol;
import es.florida.vet.exception.RecursoNoEncontradoException;
import es.florida.vet.exception.ReglaNegocioException;
import es.florida.vet.repository.AuxiliarRepository;
import es.florida.vet.repository.PedidoRepository;
import es.florida.vet.repository.UsuarioRepository;
import es.florida.vet.repository.VeterinarioRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.stream.Collectors;

/**
 * Edición y baja de cuentas desde administración.
 *
 * Una baja NUNCA borra la fila: pone activo = false. Así los pedidos, firmas y movimientos
 * que hizo esa persona conservan su autoría, y la cuenta se puede reactivar. Una cuenta
 * desactivada no puede iniciar sesión y pierde la sesión que tuviera abierta.
 */
@Service
public class UsuarioService {

    /** Estados en los que un pedido aún necesita (o puede necesitar) la firma de su veterinario. */
    private static final List<EstadoPedido> ESPERAN_FIRMA = List.of(
            EstadoPedido.BORRADOR, EstadoPedido.PENDIENTE_FIRMA, EstadoPedido.FIRMADO, EstadoPedido.LISTO_PREPARAR);

    private final UsuarioRepository usuarioRepository;
    private final VeterinarioRepository veterinarioRepository;
    private final AuxiliarRepository auxiliarRepository;
    private final PedidoRepository pedidoRepository;

    public UsuarioService(UsuarioRepository usuarioRepository, VeterinarioRepository veterinarioRepository,
                          AuxiliarRepository auxiliarRepository, PedidoRepository pedidoRepository) {
        this.usuarioRepository = usuarioRepository;
        this.veterinarioRepository = veterinarioRepository;
        this.auxiliarRepository = auxiliarRepository;
        this.pedidoRepository = pedidoRepository;
    }

    @Transactional(readOnly = true)
    public List<UsuarioAdminResponse> listar() {
        return usuarioRepository.findAllByOrderByRolAscNombreCompletoAsc().stream().map(this::respuesta).toList();
    }

    @Transactional
    public UsuarioAdminResponse editar(Long id, UsuarioEdicionRequest datos) {
        Usuario usuario = buscar(id);
        usuario.setNombreCompleto(datos.nombreCompleto().trim());
        veterinarioRepository.findByUsuarioId(id).ifPresent(v -> {
            v.setTelefono(vacioANulo(datos.telefono()));
            v.setEmail(vacioANulo(datos.email()));
        });
        return respuesta(usuario);
    }

    @Transactional
    public UsuarioAdminResponse cambiarActivo(Long id, boolean activo, String quienLoHace) {
        Usuario usuario = buscar(id);
        if (usuario.isActivo() == activo) {
            return respuesta(usuario);
        }
        if (!activo) {
            comprobarQueSePuedeDesactivar(usuario, quienLoHace);
        }
        usuario.setActivo(activo);
        return respuesta(usuario);
    }

    private void comprobarQueSePuedeDesactivar(Usuario usuario, String quienLoHace) {
        if (usuario.getUsername().equals(quienLoHace)) {
            throw new ReglaNegocioException("No puedes desactivar tu propia cuenta");
        }
        if (usuario.getRol() == Rol.ADMIN && usuarioRepository.countByRolAndActivoTrue(Rol.ADMIN) <= 1) {
            throw new ReglaNegocioException("Debe quedar al menos una cuenta de administración activa");
        }
        var veterinario = veterinarioRepository.findByUsuarioId(usuario.getId());
        if (veterinario.isEmpty()) {
            return;
        }
        Veterinario v = veterinario.get();
        var responsable = v.getClinica().getVeterinarioResponsable();
        if (responsable != null && responsable.getId().equals(v.getId())) {
            throw new ReglaNegocioException("Es el veterinario responsable de " + v.getClinica().getNombre()
                    + ". Asigna antes otro responsable a la clínica");
        }
        List<Pedido> pendientes = pedidosQueEsperanSuFirma(v);
        if (!pendientes.isEmpty()) {
            String numeros = pendientes.stream().map(p -> "#" + p.getId()).collect(Collectors.joining(", "));
            throw new ReglaNegocioException("Tiene pedidos asignados que aún necesitan su firma (" + numeros
                    + "). Firmarlos, rechazarlos o cancelarlos antes de desactivarlo");
        }
    }

    /** Pedidos asignados a este veterinario que no están cerrados y aún no tienen su firma válida. */
    private List<Pedido> pedidosQueEsperanSuFirma(Veterinario v) {
        return pedidoRepository.findByVeterinarioIdAndEstadoIn(v.getId(), ESPERAN_FIRMA).stream()
                .filter(p -> AutorizacionPedido.motivoFirmaNoValida(p) != null)
                .toList();
    }

    private UsuarioAdminResponse respuesta(Usuario u) {
        var veterinario = veterinarioRepository.findByUsuarioId(u.getId());
        if (veterinario.isPresent()) {
            Veterinario v = veterinario.get();
            var responsable = v.getClinica().getVeterinarioResponsable();
            return new UsuarioAdminResponse(u.getId(), u.getUsername(), u.getNombreCompleto(), u.getRol().name(),
                    u.isActivo(), v.getClinica().getId(), v.getClinica().getNombre(), v.getNumeroColegiado(),
                    v.getTelefono(), v.getEmail(), responsable != null && responsable.getId().equals(v.getId()),
                    pedidosQueEsperanSuFirma(v).size());
        }
        Auxiliar a = auxiliarRepository.findByUsuarioId(u.getId()).orElse(null);
        return new UsuarioAdminResponse(u.getId(), u.getUsername(), u.getNombreCompleto(), u.getRol().name(),
                u.isActivo(), a == null ? null : a.getClinica().getId(), a == null ? null : a.getClinica().getNombre(),
                null, null, null, false, 0);
    }

    private Usuario buscar(Long id) {
        return usuarioRepository.findById(id)
                .orElseThrow(() -> new RecursoNoEncontradoException("El usuario no existe"));
    }

    private static String vacioANulo(String texto) {
        return texto == null || texto.isBlank() ? null : texto.trim();
    }
}
