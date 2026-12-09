package es.florida.vet.service;

import es.florida.vet.dto.PedidoResponse;
import es.florida.vet.dto.ProductoResponse;
import es.florida.vet.entity.Pedido;
import es.florida.vet.enums.EstadoPedido;
import es.florida.vet.repository.PagoRepository;
import es.florida.vet.repository.PedidoRepository;
import es.florida.vet.repository.ProductoRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Resumen inicial para la pantalla de inicio, distinto según el rol. */
@Service
public class DashboardService {

    private final PedidoRepository pedidoRepository;
    private final ProductoRepository productoRepository;
    private final SesionService sesionService;
    private final PagoRepository pagoRepository;

    @org.springframework.beans.factory.annotation.Value("${vetstock.reservas.horas-caducidad:72}")
    private long horasCaducidad;

    public DashboardService(PedidoRepository pedidoRepository,
                            ProductoRepository productoRepository,
                            SesionService sesionService,
                            PagoRepository pagoRepository) {
        this.pedidoRepository = pedidoRepository;
        this.productoRepository = productoRepository;
        this.sesionService = sesionService;
        this.pagoRepository = pagoRepository;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> resumen(String username, boolean esAdmin) {
        Map<String, Object> datos = new LinkedHashMap<>();

        if (esAdmin) {
            List<Pedido> ultimos = pedidoRepository.findAllByOrderByFechaCreacionDesc();
            datos.put("pendientesFirma", ultimos.stream().filter(DashboardService::necesitaFirma).count());
            datos.put("pendientesPago", ultimos.stream().filter(DashboardService::pagoPendiente).count());
            // Listo de verdad = firma válida y pago completo (mismo cálculo que la lista de pedidos)
            Map<Long, java.math.BigDecimal> confirmados = new java.util.HashMap<>();
            pagoRepository.findByEstado(es.florida.vet.enums.EstadoPago.CONFIRMADO)
                    .forEach(pago -> confirmados.put(pago.getPedido().getId(), pago.getImporte()));
            datos.put("listosPreparar", ultimos.stream()
                    .filter(p -> AutorizacionPedido.de(p, confirmados.get(p.getId())).listoParaPreparar()).count());
            datos.put("enPreparacion", pedidoRepository.countByEstado(EstadoPedido.EN_PREPARACION));
            datos.put("preparados", pedidoRepository.countByEstado(EstadoPedido.PREPARADO));
            datos.put("expedidos", pedidoRepository.countByEstado(EstadoPedido.EXPEDIDO));
            long stockBajo = productoRepository.findAllByOrderByNombreAsc().stream()
                    .filter(p -> p.isActivo() && p.isStockBajo()).count();
            datos.put("productosStockBajo", stockBajo);
            datos.put("ultimosPedidos", ultimos.stream().limit(5).map(PedidoResponse::desde).toList());
        } else {
            var usuario = sesionService.usuarioActual(username);
            Long clinica = sesionService.clinicaDelUsuario(usuario).orElse(null);
            List<Pedido> pedidos = (clinica == null) ? List.of()
                    : pedidoRepository.findByClinicaIdOrderByFechaCreacionDesc(clinica);
            datos.put("pendientesFirma", pedidos.stream().filter(DashboardService::necesitaFirma).count());
            datos.put("pendientesPago", pedidos.stream().filter(DashboardService::pagoPendiente).count());
            datos.put("enCamino", pedidos.stream().filter(p -> p.getEstado() == EstadoPedido.PREPARADO
                    || p.getEstado() == EstadoPedido.EN_PREPARACION).count());
            datos.put("expedidos", pedidos.stream().filter(p -> p.getEstado() == EstadoPedido.EXPEDIDO).count());
            datos.put("ultimosPedidos", pedidos.stream().limit(5).map(PedidoResponse::desde).map(PedidoResponse::sinLogisticaInterna).toList());
        }
        return datos;
    }

    /** Ventana para avisar de reservas que caducan pronto (horas). */
    static final long AVISO_CADUCIDAD_HORAS = 24;

    /**
     * Indicadores del panel de administración. Se calculan con las mismas reglas que la lista de
     * pedidos (AutorizacionPedido), así el número de cada tarjeta coincide con la lista que abre.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> kpis() {
        List<Pedido> pedidos = pedidoRepository.findAllByOrderByFechaCreacionDesc();
        Map<Long, java.math.BigDecimal> confirmados = new java.util.HashMap<>();
        pagoRepository.findByEstado(es.florida.vet.enums.EstadoPago.CONFIRMADO)
                .forEach(pago -> confirmados.put(pago.getPedido().getId(), pago.getImporte()));
        java.time.LocalDateTime ahora = java.time.LocalDateTime.now();

        Map<String, Object> datos = new LinkedHashMap<>();
        datos.put("horasCaducidadReserva", horasCaducidad);
        datos.put("porFirmar", pedidos.stream().filter(DashboardService::necesitaFirma).count());
        datos.put("pagadosPendientesFirma", pedidos.stream()
                .filter(p -> p.getFechaPago() != null && necesitaFirma(p)).count());
        datos.put("pendientesPago", pedidos.stream().filter(DashboardService::pagoPendiente).count());
        datos.put("listosPreparar", pedidos.stream()
                .filter(p -> AutorizacionPedido.de(p, confirmados.get(p.getId())).listoParaPreparar()).count());
        datos.put("enPreparacion", pedidos.stream().filter(p -> p.getEstado() == EstadoPedido.EN_PREPARACION).count());
        datos.put("preparados", pedidos.stream().filter(p -> p.getEstado() == EstadoPedido.PREPARADO).count());
        datos.put("expedidos30Dias", pedidos.stream().filter(p -> p.getEstado() == EstadoPedido.EXPEDIDO
                && p.getFechaExpedicion() != null && p.getFechaExpedicion().isAfter(ahora.minusDays(30))).count());

        // Stock crítico: disponible por debajo o igual al mínimo, ordenado por lo que falta
        datos.put("stockCritico", productoRepository.findAllByOrderByNombreAsc().stream()
                .filter(p -> p.isActivo() && p.isStockBajo())
                .sorted(java.util.Comparator.comparingInt(p -> p.getStockDisponible() - p.getStockMinimo()))
                .map(p -> {
                    Map<String, Object> fila = new LinkedHashMap<>();
                    fila.put("id", p.getId());
                    fila.put("codigo", p.getCodigo());
                    fila.put("nombre", p.getNombre());
                    fila.put("disponible", p.getStockDisponible());
                    fila.put("minimo", p.getStockMinimo());
                    return fila;
                }).toList());

        // Reservas que caducan en las próximas horas: enviados a firma, sin pago, aún con reserva
        datos.put("reservasPorCaducar", pedidos.stream()
                .filter(p -> p.getFechaPago() == null && p.getFechaEnvioFirma() != null
                        && (p.getEstado() == EstadoPedido.PENDIENTE_FIRMA || p.getEstado() == EstadoPedido.FIRMADO))
                .map(p -> Map.entry(p, p.getFechaEnvioFirma().plusHours(horasCaducidad)))
                .filter(e -> e.getValue().isBefore(ahora.plusHours(AVISO_CADUCIDAD_HORAS)))
                .sorted(Map.Entry.comparingByValue())
                .map(e -> {
                    Pedido p = e.getKey();
                    Map<String, Object> fila = new LinkedHashMap<>();
                    fila.put("id", p.getId());
                    fila.put("clinica", p.getClinica().getNombre());
                    fila.put("estado", p.getEstado().name());
                    fila.put("total", p.getTotal());
                    fila.put("caducaEl", e.getValue());
                    return fila;
                }).toList());

        // Volumen de pedidos en curso o expedidos (sin borradores ni cancelados)
        List<Pedido> conVolumen = pedidos.stream()
                .filter(p -> p.getEstado() != EstadoPedido.BORRADOR && p.getEstado() != EstadoPedido.CANCELADO).toList();
        datos.put("volumenPorSalida", agrupar(conVolumen,
                p -> p.getDestino() == null ? "Sin salida asignada" : p.getDestino().getEtiqueta()));
        datos.put("volumenPorClinica", agrupar(conVolumen, p -> p.getClinica().getNombre()));
        return datos;
    }

    private static List<Map<String, Object>> agrupar(List<Pedido> pedidos, java.util.function.Function<Pedido, String> clave) {
        Map<String, List<Pedido>> grupos = pedidos.stream()
                .collect(java.util.stream.Collectors.groupingBy(clave, java.util.TreeMap::new, java.util.stream.Collectors.toList()));
        return grupos.entrySet().stream()
                .map(e -> {
                    Map<String, Object> fila = new LinkedHashMap<>();
                    fila.put("nombre", e.getKey());
                    fila.put("pedidos", e.getValue().size());
                    fila.put("importe", e.getValue().stream().map(Pedido::getTotal)
                            .filter(java.util.Objects::nonNull).reduce(java.math.BigDecimal.ZERO, java.math.BigDecimal::add));
                    return fila;
                })
                .sorted((a, b) -> Integer.compare((int) b.get("pedidos"), (int) a.get("pedidos")))
                .toList();
    }

    /**
     * Necesita firma = aún en el circuito de firma y sin firma VÁLIDA del veterinario asignado
     * (incluye pedidos con una firma de otra persona), lo haya creado quien lo haya creado.
     */
    private static boolean necesitaFirma(Pedido p) {
        return (p.getEstado() == EstadoPedido.PENDIENTE_FIRMA || p.getEstado() == EstadoPedido.FIRMADO
                || p.getEstado() == EstadoPedido.LISTO_PREPARAR)
                && AutorizacionPedido.motivoFirmaNoValida(p) != null;
    }

    /** Pendiente de pago = enviado a firma (firmado o no) y sin pago confirmado. */
    private static boolean pagoPendiente(Pedido p) {
        return p.getFechaPago() == null && (p.getEstado() == EstadoPedido.PENDIENTE_FIRMA
                || p.getEstado() == EstadoPedido.FIRMADO);
    }
}
