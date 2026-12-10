package es.florida.vet.dto;

/**
 * Documento que el servidor genera al descargarlo (factura u hoja de pedido).
 * tipo: FACTURA o PEDIDO; url: ruta de descarga protegida por sesión.
 */
public record DocumentoGeneradoResponse(String tipo, String titulo, String nombreArchivo, String url) {
}
