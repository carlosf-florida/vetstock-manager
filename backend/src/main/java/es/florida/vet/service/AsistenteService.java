package es.florida.vet.service;

import es.florida.vet.dto.RespuestaAsistente;
import es.florida.vet.dto.RespuestaAsistente.Elemento;
import es.florida.vet.dto.RespuestaAsistente.Enlace;
import es.florida.vet.dto.RespuestaAsistente.Pregunta;
import es.florida.vet.entity.Bulto;
import es.florida.vet.entity.Clinica;
import es.florida.vet.entity.Palet;
import es.florida.vet.entity.Pedido;
import es.florida.vet.entity.Usuario;
import es.florida.vet.enums.EstadoPago;
import es.florida.vet.enums.EstadoPedido;
import es.florida.vet.enums.Rol;
import es.florida.vet.exception.RecursoNoEncontradoException;
import es.florida.vet.repository.ClinicaRepository;
import es.florida.vet.repository.PagoRepository;
import es.florida.vet.repository.PaletRepository;
import es.florida.vet.repository.PedidoRepository;
import es.florida.vet.repository.ProductoRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;

/**
 * Asistente VetStock: preguntas guiadas con respuestas calculadas, sin IA.
 *
 * Cada pregunta declara qué roles pueden hacerla. Las respuestas reutilizan las mismas reglas que el
 * resto de la aplicación (AutorizacionPedido) y respetan los mismos límites: una clínica solo ve sus
 * pedidos y nunca la logística interna (salidas, bultos, palets); administración lo ve todo.
 */
@Service
public class AsistenteService {

    private static final int MAX_ELEMENTOS = 10;
    private static final long AVISO_CADUCIDAD_HORAS = 24;
    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final Set<Rol> CLINICA = EnumSet.of(Rol.VETERINARIO, Rol.AUXILIAR);
    private static final Set<Rol> TODOS = EnumSet.allOf(Rol.class);

    /** Catálogo de preguntas. El orden es el que se muestra. */
    private enum Tema {
        MI_FIRMA("¿Qué pedidos esperan mi firma?", "DATOS", EnumSet.of(Rol.VETERINARIO)),
        FIRMA_CLINICA("¿Qué pedidos esperan la firma del veterinario?", "DATOS", EnumSet.of(Rol.AUXILIAR)),
        PAGO_CLINICA("¿Qué pedidos falta pagar?", "DATOS", CLINICA),
        POR_QUE_NO_AVANZA("¿Por qué no avanza mi pedido?", "DATOS", CLINICA),
        EN_CAMINO("¿Qué pedidos están en preparación o enviados?", "DATOS", CLINICA),
        BORRADORES("¿Tengo borradores sin enviar?", "DATOS", CLINICA),
        ESTADO_CLINICA("¿Puede mi clínica hacer pedidos?", "DATOS", CLINICA),
        LISTOS_PREPARAR("¿Qué pedidos puedo preparar ya?", "DATOS", EnumSet.of(Rol.ADMIN)),
        PAGADOS_SIN_FIRMA("¿Qué pedidos están pagados pero sin firma válida?", "DATOS", EnumSet.of(Rol.ADMIN)),
        RESERVAS("¿Alguna reserva de stock caduca pronto?", "DATOS", TODOS),
        STOCK_CRITICO("¿Qué productos están en stock crítico?", "DATOS", EnumSet.of(Rol.ADMIN)),
        PALETS_LISTOS("¿Qué palets puedo expedir?", "DATOS", EnumSet.of(Rol.ADMIN)),
        ODOO_PENDIENTES("¿Hay pedidos pendientes de enviar a Odoo?", "DATOS", EnumSet.of(Rol.ADMIN)),
        GUIA_CICLO("¿Cómo avanza un pedido?", "GUIA", TODOS),
        GUIA_RESERVA("¿Cuánto dura la reserva de stock?", "GUIA", TODOS);

        final String texto;
        final String tipo;
        final Set<Rol> roles;

        Tema(String texto, String tipo, Set<Rol> roles) {
            this.texto = texto;
            this.tipo = tipo;
            this.roles = roles;
        }
    }

    private final PedidoRepository pedidoRepository;
    private final PagoRepository pagoRepository;
    private final ProductoRepository productoRepository;
    private final PaletRepository paletRepository;
    private final SesionService sesionService;
    private final ClinicaRepository clinicaRepository;

    @Value("${vetstock.reservas.horas-caducidad:72}")
    private long horasCaducidad;

    public AsistenteService(PedidoRepository pedidoRepository, PagoRepository pagoRepository,
                            ProductoRepository productoRepository, PaletRepository paletRepository,
                            SesionService sesionService, ClinicaRepository clinicaRepository) {
        this.pedidoRepository = pedidoRepository;
        this.pagoRepository = pagoRepository;
        this.productoRepository = productoRepository;
        this.paletRepository = paletRepository;
        this.sesionService = sesionService;
        this.clinicaRepository = clinicaRepository;
    }

    @Transactional(readOnly = true)
    public List<Pregunta> preguntas(String username) {
        Rol rol = sesionService.usuarioActual(username).getRol();
        return java.util.Arrays.stream(Tema.values())
                .filter(t -> t.roles.contains(rol))
                .map(t -> new Pregunta(t.name(), t.texto, t.tipo))
                .toList();
    }

    @Transactional(readOnly = true)
    public RespuestaAsistente responder(String username, String preguntaId) {
        Usuario usuario = sesionService.usuarioActual(username);
        Tema tema;
        try {
            tema = Tema.valueOf(preguntaId);
        } catch (IllegalArgumentException e) {
            tema = null;
        }
        // Una pregunta de otro rol se trata igual que una inexistente: no se revela que existe
        if (tema == null || !tema.roles.contains(usuario.getRol())) {
            throw new RecursoNoEncontradoException("El asistente no tiene esa pregunta");
        }
        boolean admin = usuario.getRol() == Rol.ADMIN;
        return switch (tema) {
            case MI_FIRMA -> lista(tema, pedidosVisibles(usuario).stream()
                            .filter(AsistenteService::necesitaFirma)
                            .filter(p -> p.getVeterinario().getUsuario().getId().equals(usuario.getId())).toList(),
                    p -> new Elemento("Pedido #" + p.getId(), "Total " + dinero(p.getTotal())
                            + (p.getFechaPago() != null ? " · ya pagado" : " · aún sin pagar"), enlacePedido(p, false)),
                    "No tienes pedidos pendientes de tu firma.",
                    n -> n + (n == 1 ? " pedido espera tu firma. Sin ella no se puede preparar, aunque esté pagado." : " pedidos esperan tu firma. Sin ella no se pueden preparar, aunque estén pagados."),
                    new Enlace("Ver mis pedidos", "/mis-pedidos"));
            case FIRMA_CLINICA -> lista(tema, pedidosVisibles(usuario).stream().filter(AsistenteService::necesitaFirma).toList(),
                    p -> new Elemento("Pedido #" + p.getId(), "Debe firmarlo " + p.getVeterinario().getUsuario().getNombreCompleto(),
                            enlacePedido(p, false)),
                    "Ningún pedido de tu clínica espera firma.",
                    n -> n + (n == 1 ? " pedido espera" : " pedidos esperan") + " la firma del veterinario asignado. Un auxiliar no puede firmar.",
                    new Enlace("Ver mis pedidos", "/mis-pedidos"));
            case PAGO_CLINICA -> lista(tema, pedidosVisibles(usuario).stream().filter(AsistenteService::pagoPendiente).toList(),
                    p -> new Elemento("Pedido #" + p.getId(), "Pendiente " + dinero(p.getTotal()) + " · reserva hasta "
                            + fecha(p.getFechaEnvioFirma().plusHours(horasCaducidad)), enlacePedido(p, false)),
                    "No tienes pedidos pendientes de pago.",
                    n -> n + (n == 1 ? " pedido está" : " pedidos están") + " sin pagar. Se puede pagar antes o después de la firma.",
                    new Enlace("Ver mis pedidos", "/mis-pedidos"));
            case POR_QUE_NO_AVANZA -> porQueNoAvanza(tema, usuario);
            case EN_CAMINO -> lista(tema, pedidosVisibles(usuario).stream()
                            .filter(p -> p.getEstado() == EstadoPedido.EN_PREPARACION || p.getEstado() == EstadoPedido.PREPARADO
                                    || (p.getEstado() == EstadoPedido.EXPEDIDO && p.getFechaExpedicion() != null
                                    && p.getFechaExpedicion().isAfter(LocalDateTime.now().minusDays(30)))).toList(),
                    p -> new Elemento("Pedido #" + p.getId(), switch (p.getEstado()) {
                        case EN_PREPARACION -> "Se está preparando en el almacén";
                        case PREPARADO -> "Preparado, pendiente de salir del almacén";
                        default -> "Enviado el " + fecha(p.getFechaExpedicion());
                    }, enlacePedido(p, false)),
                    "No tienes pedidos en preparación ni enviados en los últimos 30 días.",
                    n -> n + (n == 1 ? " pedido está" : " pedidos están") + " en preparación o se " + (n == 1 ? "ha" : "han") + " enviado en los últimos 30 días.",
                    new Enlace("Ver mis pedidos", "/mis-pedidos"));
            case BORRADORES -> lista(tema, pedidosVisibles(usuario).stream().filter(p -> p.getEstado() == EstadoPedido.BORRADOR).toList(),
                    p -> new Elemento("Borrador #" + p.getId(), "Total " + dinero(p.getTotal()) + " · no reserva stock hasta enviarlo a firma",
                            enlacePedido(p, false)),
                    "No tienes borradores pendientes.",
                    n -> n + (n == 1 ? " borrador" : " borradores") + " sin enviar. Mientras sea borrador no se reserva stock.",
                    new Enlace("Ver mis pedidos", "/mis-pedidos"));
            case LISTOS_PREPARAR -> {
                Map<Long, BigDecimal> pagos = pagosConfirmados();
                yield lista(tema, pedidosVisibles(usuario).stream()
                                .filter(p -> AutorizacionPedido.de(p, pagos.get(p.getId())).listoParaPreparar()).toList(),
                        p -> new Elemento("Pedido #" + p.getId(), p.getClinica().getNombre() + " · " + dinero(p.getTotal()), enlacePedido(p, true)),
                        "No hay pedidos listos: todos esperan firma, pago o ya están en marcha.",
                        n -> n + (n == 1 ? " pedido tiene" : " pedidos tienen") + " firma válida y pago completo: se pueden preparar.",
                        new Enlace("Abrir la lista", "/admin/pedidos?situacion=LISTO"));
            }
            case PAGADOS_SIN_FIRMA -> lista(tema, pedidosVisibles(usuario).stream()
                            .filter(p -> p.getFechaPago() != null && necesitaFirma(p)).toList(),
                    p -> new Elemento("Pedido #" + p.getId(), p.getClinica().getNombre() + " · " + AutorizacionPedido.motivoFirmaNoValida(p),
                            enlacePedido(p, true)),
                    "No hay pedidos pagados sin firma válida.",
                    n -> n + (n == 1 ? " pedido está pagado pero no se puede preparar" : " pedidos están pagados pero no se pueden preparar") + " hasta tener la firma válida.",
                    new Enlace("Abrir la lista", "/admin/pedidos?vista=PAGADO_PENDIENTE_FIRMA"));
            case RESERVAS -> reservas(tema, usuario, admin);
            case STOCK_CRITICO -> lista(tema, productoRepository.findAllByOrderByNombreAsc().stream()
                            .filter(p -> p.isActivo() && p.isStockBajo()).toList(),
                    p -> new Elemento(p.getNombre(), p.getStockDisponible() + " disponibles · mínimo " + p.getStockMinimo(), "/admin/stock"),
                    "Todo el catálogo está por encima de su stock mínimo.",
                    n -> n + (n == 1 ? " producto está" : " productos están") + " en su mínimo o por debajo. Registra una entrada de stock cuando llegue mercancía.",
                    new Enlace("Ir a stock", "/admin/stock"));
            case PALETS_LISTOS -> palets(tema);
            case ODOO_PENDIENTES -> lista(tema, pedidoRepository.findTop20ByOdooSincronizacionPendienteTrueAndFechaPagoIsNotNullOrderByIdAsc(),
                    p -> new Elemento("Pedido #" + p.getId(), p.getClinica().getNombre()
                            + (p.getOdooUltimoError() != null ? " · último error: " + p.getOdooUltimoError() : ""), enlacePedido(p, true)),
                    "Todos los pedidos pagados están enviados a Odoo.",
                    n -> n + (n == 1 ? " pedido pagado" : " pedidos pagados") + " aún no " + (n == 1 ? "está" : "están") + " en Odoo. Se reintentan solos cada pocos minutos.",
                    new Enlace("Ir a Odoo", "/admin/odoo"));
            case ESTADO_CLINICA -> estadoClinica(tema, usuario);
            case GUIA_CICLO -> guia(tema, admin
                    ? "Un pedido solo se prepara con la firma válida del veterinario asignado y el pago completo. Después se prepara, se agrupa en bultos y palets por salida, y se expide."
                    : "Un pedido solo se prepara con la firma válida del veterinario asignado y el pago completo. Firma y pago pueden hacerse en cualquier orden.",
                    List.of(
                            new Elemento("1. Borrador", "Lo preparas en el carrito. Todavía no reserva stock.", null),
                            new Elemento("2. Enviado a firma", "Se reserva el stock y el veterinario asignado recibe el pedido para firmar.", null),
                            new Elemento("3. Firma y pago", "El veterinario firma y la clínica paga, en cualquier orden.", null),
                            new Elemento("4. Preparación", "Con las dos cosas hechas, el almacén lo prepara.", null),
                            new Elemento("5. Expedido", "Sale del almacén y el stock se descuenta definitivamente.", null)));
            case GUIA_RESERVA -> guia(tema,
                    "Al enviar un pedido a firma se reserva su stock durante " + horasCaducidad + " horas. Si en ese plazo no se paga, el pedido se cancela solo y el stock vuelve al catálogo.",
                    List.of(new Elemento("Pagado a tiempo", "La reserva se mantiene hasta que el pedido se expide, aunque falte la firma.", null),
                            new Elemento("Sin pagar en plazo", "Se cancela con el motivo «reserva caducada». Se puede repetir el pedido.", null)));
        };
    }

    /** Pedidos de la clínica del usuario, o todos si es administración. */
    private List<Pedido> pedidosVisibles(Usuario usuario) {
        if (usuario.getRol() == Rol.ADMIN) {
            return pedidoRepository.findAllByOrderByFechaCreacionDesc();
        }
        return sesionService.clinicaDelUsuario(usuario)
                .map(pedidoRepository::findByClinicaIdOrderByFechaCreacionDesc)
                .orElse(List.of());
    }

    private RespuestaAsistente porQueNoAvanza(Tema tema, Usuario usuario) {
        Map<Long, BigDecimal> pagos = pagosConfirmados();
        List<Pedido> parados = pedidosVisibles(usuario).stream()
                .filter(p -> p.getEstado() == EstadoPedido.PENDIENTE_FIRMA || p.getEstado() == EstadoPedido.FIRMADO
                        || p.getEstado() == EstadoPedido.LISTO_PREPARAR)
                .filter(p -> !AutorizacionPedido.de(p, pagos.get(p.getId())).listoParaPreparar())
                .toList();
        return lista(tema, parados, p -> {
                    AutorizacionPedido a = AutorizacionPedido.de(p, pagos.get(p.getId()));
                    List<String> falta = new ArrayList<>();
                    if (!a.firmaValida()) falta.add("la firma de " + p.getVeterinario().getUsuario().getNombreCompleto());
                    if (!a.pagoCompleto()) falta.add("el pago de " + dinero(a.importePendiente()));
                    return new Elemento("Pedido #" + p.getId(), "Falta " + String.join(" y ", falta), enlacePedido(p, false));
                },
                "Ningún pedido está parado: los enviados a firma ya tienen firma y pago, o están en preparación.",
                n -> n + (n == 1 ? " pedido no puede" : " pedidos no pueden") + " prepararse todavía. Esto es lo que falta en cada uno:",
                new Enlace("Ver mis pedidos", "/mis-pedidos"));
    }

    private RespuestaAsistente reservas(Tema tema, Usuario usuario, boolean admin) {
        LocalDateTime limite = LocalDateTime.now().plusHours(AVISO_CADUCIDAD_HORAS);
        List<Pedido> porCaducar = pedidosVisibles(usuario).stream()
                .filter(AsistenteService::pagoPendiente)
                .filter(p -> p.getFechaEnvioFirma().plusHours(horasCaducidad).isBefore(limite))
                .sorted(java.util.Comparator.comparing(Pedido::getFechaEnvioFirma))
                .toList();
        return lista(tema, porCaducar,
                p -> new Elemento("Pedido #" + p.getId(), (admin ? p.getClinica().getNombre() + " · " : "")
                        + "caduca el " + fecha(p.getFechaEnvioFirma().plusHours(horasCaducidad)) + " si no se paga", enlacePedido(p, admin)),
                "Ninguna reserva caduca en las próximas 24 horas.",
                n -> n + (n == 1 ? " reserva caduca" : " reservas caducan") + " en las próximas 24 horas. Si no se pagan, el pedido se cancela y el stock vuelve al catálogo.",
                admin ? new Enlace("Ver pendientes de pago", "/admin/pedidos?situacion=PAGO") : new Enlace("Ver mis pedidos", "/mis-pedidos"));
    }

    private RespuestaAsistente palets(Tema tema) {
        List<Palet> abiertos = paletRepository.findAllByOrderByIdDesc().stream()
                .filter(p -> p.getFechaExpedicion() == null && !p.getBultos().isEmpty()).toList();
        List<Palet> listos = abiertos.stream()
                .filter(p -> p.getBultos().stream().map(Bulto::getPedido).allMatch(x -> x.getEstado() == EstadoPedido.EXPEDIDO))
                .toList();
        long esperando = abiertos.size() - listos.size();
        String resumenVacio = "Ningún palet está listo para expedir." + (esperando > 0
                ? " Hay " + esperando + (esperando == 1 ? " palet" : " palets") + " con pedidos aún sin expedir."
                : "");
        return lista(tema, listos,
                p -> new Elemento(p.getIdentificador(), "Salida " + p.getDestino().getEtiqueta() + " · " + p.getBultos().size()
                        + (p.getBultos().size() == 1 ? " bulto" : " bultos"), "/admin/palets"),
                resumenVacio,
                n -> n + (n == 1 ? " palet tiene" : " palets tienen") + " todos sus pedidos expedidos: ya se puede registrar su salida.",
                new Enlace("Ir a palets", "/admin/palets"));
    }

    private <T> RespuestaAsistente lista(Tema tema, List<T> casos, Function<T, Elemento> aElemento, String siVacio,
                                         Function<Integer, String> resumen, Enlace verTodo) {
        int total = casos.size();
        List<Elemento> elementos = casos.stream().limit(MAX_ELEMENTOS).map(aElemento).toList();
        return new RespuestaAsistente(tema.texto, total == 0 ? siVacio : resumen.apply(total), elementos, total,
                total == 0 ? null : verTodo);
    }

    /** Si la clínica está desactivada, explica qué puede y qué no puede hacer (regla de PedidoService). */
    private RespuestaAsistente estadoClinica(Tema tema, Usuario usuario) {
        Clinica clinica = sesionService.clinicaDelUsuario(usuario).flatMap(clinicaRepository::findById)
                .orElseThrow(() -> new RecursoNoEncontradoException("Tu cuenta no está asociada a ninguna clínica"));
        if (clinica.isActiva()) {
            return new RespuestaAsistente(tema.texto, "Sí. " + clinica.getNombre()
                    + " está activa: puedes crear pedidos y enviarlos a firma.", List.of(), 0, null);
        }
        return guia(tema, "No. La distribuidora ha desactivado " + clinica.getNombre()
                        + ". Si crees que es un error, contacta con ella.",
                List.of(new Elemento("Puedes", "Entrar y consultar tus pedidos y sus documentos.", null),
                        new Elemento("No puedes", "Crear pedidos nuevos ni enviar borradores a firma.", null),
                        new Elemento("Lo que ya estaba en marcha", "Los pedidos firmados o pagados siguen su curso.", null)));
    }

    private static RespuestaAsistente guia(Tema tema, String texto, List<Elemento> pasos) {
        return new RespuestaAsistente(tema.texto, texto, pasos, pasos.size(), null);
    }

    private Map<Long, BigDecimal> pagosConfirmados() {
        Map<Long, BigDecimal> confirmados = new HashMap<>();
        pagoRepository.findByEstado(EstadoPago.CONFIRMADO)
                .forEach(pago -> confirmados.put(pago.getPedido().getId(), pago.getImporte()));
        return confirmados;
    }

    /** Mismo criterio que el panel: en el circuito de firma y sin firma válida del veterinario asignado. */
    private static boolean necesitaFirma(Pedido p) {
        return (p.getEstado() == EstadoPedido.PENDIENTE_FIRMA || p.getEstado() == EstadoPedido.FIRMADO
                || p.getEstado() == EstadoPedido.LISTO_PREPARAR)
                && AutorizacionPedido.motivoFirmaNoValida(p) != null;
    }

    /** Mismo criterio que el panel: enviado a firma y sin pago confirmado. */
    private static boolean pagoPendiente(Pedido p) {
        return p.getFechaPago() == null && p.getFechaEnvioFirma() != null
                && (p.getEstado() == EstadoPedido.PENDIENTE_FIRMA || p.getEstado() == EstadoPedido.FIRMADO);
    }

    private static String enlacePedido(Pedido p, boolean admin) {
        return (admin ? "/admin/pedidos/" : "/pedidos/") + p.getId();
    }

    private static String dinero(BigDecimal importe) {
        return NumberFormat.getCurrencyInstance(Locale.of("es", "ES")).format(Objects.requireNonNullElse(importe, BigDecimal.ZERO));
    }

    private static String fecha(LocalDateTime fecha) {
        return fecha == null ? "—" : FECHA.format(fecha);
    }
}
