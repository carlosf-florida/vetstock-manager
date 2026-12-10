package es.florida.vet.odoo;

import es.florida.vet.repository.PagoRepository;
import es.florida.vet.service.AutorizacionPedido;

import es.florida.vet.entity.Clinica;
import es.florida.vet.entity.Firma;
import es.florida.vet.entity.OdooLog;
import es.florida.vet.entity.Pedido;
import es.florida.vet.entity.Producto;
import es.florida.vet.exception.RecursoNoEncontradoException;
import es.florida.vet.exception.ReglaNegocioException;
import es.florida.vet.repository.ClinicaRepository;
import es.florida.vet.repository.OdooLogRepository;
import es.florida.vet.repository.PedidoRepository;
import es.florida.vet.repository.ProductoRepository;
import jakarta.persistence.EntityManager;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Lazy;
import jakarta.persistence.PersistenceContext;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Orquesta la sincronización con Odoo usando el ADAPTADOR configurado
 * (SIMULADO por defecto, REAL con vetstock.odoo.modo=REAL).
 *
 * Cada operación queda registrada en la tabla odoo_log. La exportación de un
 * pedido se ejecuta en su propia transacción para poder invocarla desde un
 * listener AFTER_COMMIT: un rechazo de Odoo nunca revierte el pago ni la firma.
 */
@Service
public class OdooSincronizacionService {

    private static final int MAX_ERROR_PEDIDO = 255;

    private final OdooConnector odoo;
    private final ProductoRepository productoRepository;
    private final ClinicaRepository clinicaRepository;
    private final PedidoRepository pedidoRepository;
    private final OdooLogRepository odooLogRepository;
    private final PagoRepository pagoRepository;
    private final es.florida.vet.repository.BultoRepository bultoRepository;

    @PersistenceContext
    private EntityManager entityManager;

    /** Este mismo servicio a través de su proxy, para abrir la transacción del envío. */
    @Autowired
    @Lazy
    private OdooSincronizacionService self;

    /** Cerrojos por pedido (64 «franjas»: el mismo pedido siempre cae en el mismo cerrojo). */
    private final Object[] cerrojos = new Object[64];
    {
        for (int i = 0; i < cerrojos.length; i++) cerrojos[i] = new Object();
    }

    @Value("${vetstock.odoo.modo:SIMULADO}")
    private String modo;

    public OdooSincronizacionService(OdooConnector odoo,
                                     ProductoRepository productoRepository,
                                     ClinicaRepository clinicaRepository,
                                     PedidoRepository pedidoRepository,
                                     OdooLogRepository odooLogRepository,
                                     PagoRepository pagoRepository,
                                     es.florida.vet.repository.BultoRepository bultoRepository) {
        this.odoo = odoo;
        this.productoRepository = productoRepository;
        this.clinicaRepository = clinicaRepository;
        this.pedidoRepository = pedidoRepository;
        this.odooLogRepository = odooLogRepository;
        this.pagoRepository = pagoRepository;
        this.bultoRepository = bultoRepository;
    }

    @Transactional
    public Map<String, Object> probarConexion() {
        OdooConnector.Resultado r = odoo.probarConexion();
        odooLogRepository.save(new OdooLog("CONEXION", modo, r.exito(), r.detalle(), r.odooId()));
        return resumen("CONEXION", r);
    }

    /**
     * Sincroniza TODO el catálogo activo con Odoo. Idempotente por código.
     * Sin transacción: cada producto se guarda en su propio UPDATE corto, así una
     * llamada lenta a Odoo no deja filas de productos bloqueadas (ni el stock).
     */
    public Map<String, Object> sincronizarProductos() {
        List<Producto> productos = productoRepository.findAllByOrderByNombreAsc();
        int creados = 0, actualizados = 0, fallos = 0;
        LocalDateTime ahora = LocalDateTime.now();
        for (Producto producto : productos) {
            if (!producto.isActivo()) {
                continue;
            }
            OdooConnector.Resultado r = odoo.crearProducto(new OdooConnector.FichaProducto(
                    producto.getCodigo(), producto.getNombre(), producto.getDescripcion(), producto.getPrecio()));
            if (r.exito()) {
                if (producto.getOdooId() == null) {
                    creados++;
                } else {
                    actualizados++;
                }
                productoRepository.marcarSincronizadoOdoo(producto.getId(), r.odooId(), ahora);
            } else {
                fallos++;
            }
            odooLogRepository.save(new OdooLog("PRODUCTO", producto.getCodigo(),
                    r.exito(), r.detalle(), r.odooId()));
        }
        return resumenProductos(creados, actualizados, fallos, productos.size());
    }

    /** Sincroniza las clínicas como clientes (res.partner) de Odoo. */
    @Transactional
    public Map<String, Object> sincronizarClientes() {
        List<Clinica> clinicas = clinicaRepository.findAll();
        int creados = 0, actualizados = 0, fallos = 0;
        LocalDateTime ahora = LocalDateTime.now();
        for (Clinica clinica : clinicas) {
            if (!clinica.isActiva()) {
                continue;
            }
            OdooConnector.Resultado r = odoo.crearCliente(new OdooConnector.FichaCliente(
                    clinica.getNombre(), clinica.getDireccion(), clinica.getTelefono(),
                    nombreResponsable(clinica), clinica.getOdooId()));
            if (r.exito()) {
                if (clinica.getOdooId() == null) {
                    creados++;
                } else {
                    actualizados++;
                }
                clinica.setOdooId(r.odooId());
                clinica.setOdooSincronizado(ahora);
                clinicaRepository.save(clinica);
            } else {
                fallos++;
            }
            odooLogRepository.save(new OdooLog("CLIENTE", clinica.getNombre(),
                    r.exito(), r.detalle(), r.odooId()));
        }
        Map<String, Object> datos = baseResumen("CLIENTES");
        datos.put("creados", creados);
        datos.put("actualizados", actualizados);
        datos.put("fallos", fallos);
        return datos;
    }

    /**
     * Exporta o actualiza el sale.order al confirmarse el pago. No depende de
     * EXPEDIDO: PENDIENTE_FIRMA pagado se puede publicar y una firma posterior
     * vuelve a escribir la nota del mismo pedido de Odoo.
     *
     * Dos envíos del mismo pedido (hilo de Odoo, reintento periódico y botón del panel)
     * se ejecutan de uno en uno con un cerrojo en memoria: la aplicación corre en una sola
     * instancia. NO se bloquea la fila del pedido en MySQL, porque la llamada a Odoo puede
     * tardar hasta 30 s y la clínica tiene que poder firmar o pagar mientras tanto.
     */
    public Map<String, Object> enviarPedido(Long pedidoId) {
        synchronized (cerrojos[Math.floorMod(pedidoId.hashCode(), cerrojos.length)]) {
            // 1) Lectura corta: el pedido existe y está pagado; datos del cliente.
            //    Lanza 404/400 como antes si se pide a mano un pedido que no se puede exportar.
            PreparacionEnvio preparacion = self.prepararEnvio(pedidoId);

            // 2) Llamadas a Odoo FUERA de cualquier transacción: no se retiene ninguna fila
            //    de MySQL mientras se espera la red. Cada resultado se guarda en un UPDATE corto.
            try {
                OdooConnector.Resultado rCliente = odoo.crearCliente(preparacion.cliente());
                if (!rCliente.exito() || rCliente.odooId() == null) {
                    return self.registrarFallo(pedidoId, "Fallo al sincronizar el cliente: " + detalle(rCliente));
                }
                clinicaRepository.marcarSincronizadoOdoo(preparacion.clinicaId(), rCliente.odooId(), LocalDateTime.now());

                // No se toca ninguna transición de stock o logística. Solo se pone el catálogo al día.
                sincronizarProductos();

                OdooConnector.Resultado rPedido = odoo.crearPedido(self.prepararFichaPedido(pedidoId, rCliente.odooId()));
                if (!rPedido.exito() || rPedido.odooId() == null) {
                    return self.registrarFallo(pedidoId, "Odoo rechazó el pedido: " + detalle(rPedido));
                }
                // En una actualización el conector devuelve el id existente, nunca crea un segundo sale.order.
                return self.registrarExito(pedidoId, rPedido);
            } catch (RuntimeException e) {
                // El adaptador suele devolver Resultado.fallo; esta protección cubre errores de transporte imprevistos.
                return self.registrarFallo(pedidoId, "Error al sincronizar con Odoo: " + detalle(e));
            }
        }
    }

    /** Lo que hace falta leer de la base de datos antes de hablar con Odoo. */
    public record PreparacionEnvio(Long clinicaId, OdooConnector.FichaCliente cliente) { }

    @Transactional(readOnly = true)
    public PreparacionEnvio prepararEnvio(Long pedidoId) {
        Pedido pedido = entityManager.find(Pedido.class, pedidoId);
        if (pedido == null) {
            throw new RecursoNoEncontradoException("El pedido no existe");
        }
        if (pedido.getFechaPago() == null) {
            // El envío manual mantiene una respuesta explícita si el pago aún no está confirmado.
            throw new ReglaNegocioException("Solo se exportan a Odoo los pedidos con el pago confirmado");
        }
        Clinica clinica = pedido.getClinica();
        return new PreparacionEnvio(clinica.getId(), new OdooConnector.FichaCliente(
                clinica.getNombre(), clinica.getDireccion(), clinica.getTelefono(),
                nombreResponsable(clinica), clinica.getOdooId()));
    }

    /** Ficha del pedido con su estado ACTUAL (firma, pago, logística), leída justo antes de enviarla. */
    @Transactional(readOnly = true)
    public OdooConnector.FichaPedido prepararFichaPedido(Long pedidoId, Integer odooClienteId) {
        Pedido pedido = entityManager.find(Pedido.class, pedidoId);
        List<OdooConnector.LineaPedido> lineas = pedido.getLineas().stream()
                .map(l -> new OdooConnector.LineaPedido(
                        l.getProducto().getCodigo(), l.getCantidad(), l.getPrecioUnitario()))
                .toList();
        return fichaPedido(pedido, odooClienteId, lineas);
    }

    /** UPDATE directo del resultado: no sube la versión del pedido (ver PedidoRepository). */
    @Transactional
    public Map<String, Object> registrarExito(Long pedidoId, OdooConnector.Resultado rPedido) {
        pedidoRepository.marcarEnviadoAOdoo(pedidoId, rPedido.odooId(), LocalDateTime.now());
        odooLogRepository.save(new OdooLog("PEDIDO", pedidoId.toString(), true, detalle(rPedido), rPedido.odooId()));
        return resumenPedido(pedidoId, true, detalle(rPedido), rPedido.odooId());
    }

    /** El pedido sigue «pendiente de sincronizar» con el motivo; lo recoge el reintento. */
    @Transactional
    public Map<String, Object> registrarFallo(Long pedidoId, String detalle) {
        String detalleSeguro = limitar(detalle);
        Integer odooId = pedidoRepository.findById(pedidoId).map(Pedido::getOdooId).orElse(null);
        pedidoRepository.marcarFalloOdoo(pedidoId, detalleSeguro);
        odooLogRepository.save(new OdooLog("PEDIDO", pedidoId.toString(), false, detalleSeguro, odooId));
        return resumenPedido(pedidoId, false, detalleSeguro, odooId);
    }

    @Transactional(readOnly = true)
    public Map<String, Object> estado() {
        Map<String, Object> datos = new LinkedHashMap<>();
        datos.put("modo", modo);
        datos.put("productoSincronizados", productoRepository.findAllByOrderByNombreAsc().stream()
                .filter(p -> p.getOdooId() != null).count());
        datos.put("productosTotales", productoRepository.findAllByOrderByNombreAsc().stream()
                .filter(Producto::isActivo).count());
        datos.put("clientesSincronizados", clinicaRepository.findAll().stream()
                .filter(c -> c.getOdooId() != null).count());
        datos.put("pedidosExportados", pedidoRepository.findAll().stream()
                .filter(p -> p.getOdooId() != null).count());
        datos.put("pedidosPendientes", pedidoRepository.countByOdooSincronizacionPendienteTrueAndFechaPagoIsNotNull());
        return datos;
    }

    @Transactional(readOnly = true)
    public List<OdooLog> log() {
        return odooLogRepository.findTop50ByOrderByIdDesc();
    }

    // ----- helpers -----

    private OdooConnector.FichaPedido fichaPedido(Pedido pedido, Integer odooClienteId,
                                                   List<OdooConnector.LineaPedido> lineas) {
        Firma firma = pedido.getFirma();
        // Misma regla que la preparación: firma del veterinario asignado sobre el contenido actual
        AutorizacionPedido autorizacion = AutorizacionPedido.de(pedido, importeConfirmado(pedido));
        boolean firmado = autorizacion.firmaValida();
        String firmanteNombre = firmado && firma.getUsuario() != null
                ? firma.getUsuario().getNombreCompleto() : null;
        String firmanteRol = firmado && firma.getUsuario() != null && firma.getUsuario().getRol() != null
                ? firma.getUsuario().getRol().name() : null;
        String numeroColegiado = firmado ? firma.getNumeroColegiado() : null;
        String estadoPedido = pedido.getEstado() == null ? null : pedido.getEstado().name();
        es.florida.vet.service.PesoPedido peso = es.florida.vet.service.PesoPedido.de(pedido);

        return new OdooConnector.FichaPedido("VSM-" + pedido.getId(), odooClienteId, lineas,
                pedido.getOdooId(), firmado ? "FIRMADO" : "PENDIENTE",
                nombreResponsable(pedido), firmanteNombre, firmanteRol, numeroColegiado, estadoPedido,
                pedido.getIvaPorcentaje(), pedido.getBaseImponible(), pedido.getImporteIva(),
                pedido.getTotal(), pedido.getMoneda(), autorizacion.pagoCompleto(), autorizacion.firmaValida(),
                pedido.getCreadoPor() == null ? null : pedido.getCreadoPor().getNombreCompleto(),
                // VetStock es la fuente: bultos calculados por peso (vacío si faltan pesos),
                // salida asignada o prevista (o vacía) y peso total (solo si está completo)
                peso.bultosCalculados(),
                pedido.getSalidaPrevista() == null ? null : pedido.getSalidaPrevista().getEtiqueta(),
                peso.completo() ? peso.pesoTotalKg() : null,
                pedido.getClinica().getDireccion());
    }

    private java.math.BigDecimal importeConfirmado(Pedido pedido) {
        return pagoRepository.findByPedidoIdOrderByFechaInicioDesc(pedido.getId()).stream()
                .filter(p -> p.getEstado() == es.florida.vet.enums.EstadoPago.CONFIRMADO)
                .map(es.florida.vet.entity.Pago::getImporte)
                .findFirst().orElse(null);
    }

    private String limitar(String texto) {
        String seguro = (texto == null || texto.isBlank()) ? "Error sin detalle de Odoo" : texto;
        return seguro.length() <= MAX_ERROR_PEDIDO ? seguro : seguro.substring(0, MAX_ERROR_PEDIDO);
    }

    private String detalle(OdooConnector.Resultado resultado) {
        return resultado == null ? "Odoo no devolvió resultado" : detalle(resultado.detalle());
    }

    private String detalle(Throwable error) {
        return detalle(error == null ? null : error.getMessage());
    }

    private String detalle(String detalle) {
        return (detalle == null || detalle.isBlank()) ? "Sin detalle" : detalle;
    }

    private Map<String, Object> resumen(String tipo, OdooConnector.Resultado r) {
        Map<String, Object> datos = baseResumen(tipo);
        datos.put("exito", r.exito());
        datos.put("detalle", detalle(r));
        datos.put("odooId", r.odooId());
        return datos;
    }

    private Map<String, Object> resumenProductos(int creados, int actualizados, int fallos, int total) {
        Map<String, Object> datos = baseResumen("PRODUCTOS");
        datos.put("creados", creados);
        datos.put("actualizados", actualizados);
        datos.put("fallos", fallos);
        datos.put("total", total);
        return datos;
    }

    private Map<String, Object> resumenPedido(Long pedidoId, boolean exito, String detalle, Integer odooId) {
        Map<String, Object> datos = baseResumen("PEDIDO");
        datos.put("pedidoId", pedidoId);
        datos.put("exito", exito);
        datos.put("detalle", detalle(detalle));
        datos.put("odooId", odooId);
        return datos;
    }

    private Map<String, Object> baseResumen(String tipo) {
        Map<String, Object> datos = new LinkedHashMap<>();
        datos.put("operacion", tipo);
        datos.put("modo", modo);
        return datos;
    }

    private String nombreResponsable(Clinica clinica) {
        return clinica.getVeterinarioResponsable() == null
                ? null
                : clinica.getVeterinarioResponsable().getUsuario().getNombreCompleto();
    }

    private String nombreResponsable(Pedido pedido) {
        return pedido.getVeterinario() == null || pedido.getVeterinario().getUsuario() == null
                ? null
                : pedido.getVeterinario().getUsuario().getNombreCompleto();
    }
}
