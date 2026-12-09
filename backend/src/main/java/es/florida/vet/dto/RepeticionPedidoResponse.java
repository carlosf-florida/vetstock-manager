package es.florida.vet.dto;

import java.math.BigDecimal;
import java.util.List;

/**
 * Propuesta para repetir un pedido: las líneas del pedido original con la cantidad que cabe
 * en el stock disponible HOY. No crea ni reserva nada; la clínica la añade a su carrito y el
 * servidor vuelve a comprobar precios y stock al crear el pedido nuevo.
 */
public record RepeticionPedidoResponse(Long pedidoId, List<Linea> lineas, int unidadesPropuestas, int lineasConAviso) {

    /** motivo: null si se puede pedir todo; si no, explica por qué la cantidad propuesta es menor. */
    public record Linea(Long productoId, String codigo, String nombre, BigDecimal precio, int cantidadOriginal,
                        int disponible, int cantidadPropuesta, String motivo) {
    }
}
