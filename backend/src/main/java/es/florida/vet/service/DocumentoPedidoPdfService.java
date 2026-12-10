package es.florida.vet.service;

import com.lowagie.text.Chunk;
import com.lowagie.text.Document;
import com.lowagie.text.DocumentException;
import com.lowagie.text.Element;
import com.lowagie.text.Font;
import com.lowagie.text.PageSize;
import com.lowagie.text.Paragraph;
import com.lowagie.text.Phrase;
import com.lowagie.text.Rectangle;
import com.lowagie.text.pdf.PdfPCell;
import com.lowagie.text.pdf.PdfPTable;
import com.lowagie.text.pdf.PdfWriter;
import es.florida.vet.entity.Clinica;
import es.florida.vet.entity.LineaPedido;
import es.florida.vet.entity.Pedido;
import es.florida.vet.enums.EstadoPedido;
import es.florida.vet.exception.ReglaNegocioException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.awt.Color;
import java.io.ByteArrayOutputStream;
import java.math.BigDecimal;
import java.text.NumberFormat;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Genera en PDF la factura y la hoja de pedido de un pedido pagado y firmado.
 *
 * Los PDF se crean al descargarlos a partir de los datos del pedido: las líneas y los importes
 * ya no pueden cambiar (la firma guarda una copia inmutable y el pago confirma el total), así que
 * el documento es siempre el mismo. No incluye datos de logística interna (salidas, bultos, palets).
 */
@Service
public class DocumentoPedidoPdfService {

    private static final Color AZUL = new Color(0x0F, 0x3A, 0x5F);
    private static final Color GRIS = new Color(0x5B, 0x67, 0x75);
    private static final Color LINEA = new Color(0xD9, 0xDF, 0xE6);
    private static final Color FONDO = new Color(0xF2, 0xF5, 0xF8);

    private static final Font TITULO = new Font(Font.HELVETICA, 20, Font.BOLD, AZUL);
    private static final Font MARCA = new Font(Font.HELVETICA, 13, Font.BOLD, AZUL);
    private static final Font NORMAL = new Font(Font.HELVETICA, 9.5f, Font.NORMAL, Color.BLACK);
    private static final Font NEGRITA = new Font(Font.HELVETICA, 9.5f, Font.BOLD, Color.BLACK);
    private static final Font SUAVE = new Font(Font.HELVETICA, 8.5f, Font.NORMAL, GRIS);
    private static final Font ETIQUETA = new Font(Font.HELVETICA, 8, Font.BOLD, GRIS);
    private static final Font CABECERA = new Font(Font.HELVETICA, 8.5f, Font.BOLD, Color.WHITE);
    private static final Font TOTAL = new Font(Font.HELVETICA, 12, Font.BOLD, AZUL);

    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy");
    private static final DateTimeFormatter FECHA_HORA = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm");
    private static final Locale ES = Locale.forLanguageTag("es-ES");

    private final String empresaNombre;
    private final String empresaNif;
    private final String empresaDireccion;
    private final String empresaEmail;

    public DocumentoPedidoPdfService(@Value("${vetstock.empresa.nombre:VetStock Manager}") String empresaNombre,
                                     @Value("${vetstock.empresa.nif:}") String empresaNif,
                                     @Value("${vetstock.empresa.direccion:}") String empresaDireccion,
                                     @Value("${vetstock.empresa.email:}") String empresaEmail) {
        this.empresaNombre = empresaNombre;
        this.empresaNif = empresaNif;
        this.empresaDireccion = empresaDireccion;
        this.empresaEmail = empresaEmail;
    }

    /** Los documentos existen cuando el pedido está pagado y con la firma válida del veterinario asignado. */
    public static boolean disponibles(Pedido pedido) {
        return pedido.getEstado() != EstadoPedido.CANCELADO
                && pedido.getFechaPago() != null
                && pedido.getFechaListoPreparar() != null
                && AutorizacionPedido.motivoFirmaNoValida(pedido) == null;
    }

    public static String numeroFactura(Pedido pedido) {
        return "F-%d-%06d".formatted(pedido.getFechaListoPreparar().getYear(), pedido.getId());
    }

    public static String nombreFactura(Pedido pedido) {
        return "factura-" + numeroFactura(pedido) + ".pdf";
    }

    public static String nombreHojaPedido(Pedido pedido) {
        return "pedido-%06d.pdf".formatted(pedido.getId());
    }

    public byte[] factura(Pedido pedido) {
        comprobar(pedido);
        return crear(documento -> {
            cabecera(documento, "Factura", List.of(
                    new String[]{"Número", numeroFactura(pedido)},
                    new String[]{"Fecha", fecha(pedido.getFechaListoPreparar())},
                    new String[]{"Pedido", "#" + pedido.getId()}));

            PdfPTable partes = tabla(new float[]{1, 1});
            partes.addCell(bloque("Emisor", lineasEmisor()));
            partes.addCell(bloque("Cliente", lineasCliente(pedido.getClinica())));
            documento.add(partes);

            documento.add(espacio(14));
            documento.add(tablaLineas(pedido));
            documento.add(espacio(8));
            documento.add(totales(pedido));

            documento.add(espacio(18));
            documento.add(new Paragraph("Pagado el " + fechaHora(pedido.getFechaPago())
                    + ". Importes en euros.", SUAVE));
        });
    }

    public byte[] hojaPedido(Pedido pedido) {
        comprobar(pedido);
        return crear(documento -> {
            cabecera(documento, "Pedido #" + pedido.getId(), List.of(
                    new String[]{"Fecha", fecha(pedido.getFechaCreacion())},
                    new String[]{"Estado", "Pagado y firmado"}));

            PdfPTable partes = tabla(new float[]{1, 1});
            partes.addCell(bloque("Clínica", lineasCliente(pedido.getClinica())));
            List<String> autorizacion = new ArrayList<>();
            autorizacion.add("Firmado por " + pedido.getFirma().getUsuario().getNombreCompleto());
            if (tieneTexto(pedido.getFirma().getNumeroColegiado())) {
                autorizacion.add("Nº de colegiado " + pedido.getFirma().getNumeroColegiado());
            }
            autorizacion.add("Firma: " + fechaHora(pedido.getFechaFirma()));
            autorizacion.add("Pago: " + fechaHora(pedido.getFechaPago()));
            partes.addCell(bloque("Autorización", autorizacion));
            documento.add(partes);

            documento.add(espacio(14));
            documento.add(tablaLineas(pedido));
            documento.add(espacio(8));
            documento.add(totales(pedido));

            if (tieneTexto(pedido.getObservaciones())) {
                documento.add(espacio(14));
                documento.add(new Paragraph("Observaciones", ETIQUETA));
                documento.add(new Paragraph(pedido.getObservaciones(), NORMAL));
            }
        });
    }

    // ------------------------------------------------------------------
    // Piezas del documento
    // ------------------------------------------------------------------

    private interface Contenido {
        void escribir(Document documento) throws DocumentException;
    }

    private byte[] crear(Contenido contenido) {
        ByteArrayOutputStream salida = new ByteArrayOutputStream();
        Document documento = new Document(PageSize.A4, 48, 48, 48, 48);
        try {
            PdfWriter.getInstance(documento, salida);
            documento.addCreator(empresaNombre);
            documento.open();
            contenido.escribir(documento);
        } catch (DocumentException e) {
            throw new IllegalStateException("No se ha podido generar el PDF", e);
        } finally {
            if (documento.isOpen()) documento.close();
        }
        return salida.toByteArray();
    }

    private void comprobar(Pedido pedido) {
        if (!disponibles(pedido)) {
            throw new ReglaNegocioException("Los documentos se generan cuando el pedido está pagado y firmado");
        }
    }

    private void cabecera(Document documento, String titulo, List<String[]> datos) throws DocumentException {
        PdfPTable cabecera = tabla(new float[]{1.3f, 1});
        PdfPCell izquierda = sinBorde();
        izquierda.addElement(new Paragraph(empresaNombre, MARCA));
        izquierda.addElement(new Paragraph(titulo, TITULO));
        cabecera.addCell(izquierda);

        PdfPTable meta = new PdfPTable(new float[]{1, 1.4f});
        for (String[] dato : datos) {
            PdfPCell etiqueta = sinBorde();
            etiqueta.setPhrase(new Phrase(dato[0], ETIQUETA));
            etiqueta.setHorizontalAlignment(Element.ALIGN_RIGHT);
            PdfPCell valor = sinBorde();
            valor.setPhrase(new Phrase(dato[1], NEGRITA));
            valor.setHorizontalAlignment(Element.ALIGN_RIGHT);
            meta.addCell(etiqueta);
            meta.addCell(valor);
        }
        PdfPCell derecha = sinBorde();
        derecha.setVerticalAlignment(Element.ALIGN_BOTTOM);
        derecha.addElement(meta);
        cabecera.addCell(derecha);
        documento.add(cabecera);

        PdfPTable raya = tabla(new float[]{1});
        PdfPCell celda = sinBorde();
        celda.setBorder(Rectangle.BOTTOM);
        celda.setBorderColor(AZUL);
        celda.setBorderWidth(1.5f);
        celda.setFixedHeight(10);
        raya.addCell(celda);
        documento.add(raya);
        documento.add(espacio(12));
    }

    private PdfPCell bloque(String titulo, List<String> lineas) {
        PdfPCell celda = sinBorde();
        celda.setPaddingRight(16);
        celda.addElement(new Paragraph(titulo, ETIQUETA));
        boolean primera = true;
        for (String linea : lineas) {
            celda.addElement(new Paragraph(linea, primera ? NEGRITA : NORMAL));
            primera = false;
        }
        return celda;
    }

    private List<String> lineasEmisor() {
        List<String> lineas = new ArrayList<>();
        lineas.add(empresaNombre);
        if (tieneTexto(empresaNif)) lineas.add("NIF " + empresaNif);
        if (tieneTexto(empresaDireccion)) lineas.add(empresaDireccion);
        if (tieneTexto(empresaEmail)) lineas.add(empresaEmail);
        return lineas;
    }

    private List<String> lineasCliente(Clinica clinica) {
        List<String> lineas = new ArrayList<>();
        lineas.add(clinica.getNombre());
        if (tieneTexto(clinica.getIdentificadorFiscal())) lineas.add("NIF " + clinica.getIdentificadorFiscal());
        if (tieneTexto(clinica.getDireccion())) lineas.add(clinica.getDireccion());
        if (tieneTexto(clinica.getEmail())) lineas.add(clinica.getEmail());
        if (tieneTexto(clinica.getTelefono())) lineas.add("Tel. " + clinica.getTelefono());
        return lineas;
    }

    private PdfPTable tablaLineas(Pedido pedido) {
        PdfPTable tabla = tabla(new float[]{1.1f, 3.4f, 0.8f, 1.2f, 1.2f});
        tabla.setHeaderRows(1);
        String[] titulos = {"Código", "Producto", "Cant.", "Precio", "Importe"};
        for (int i = 0; i < titulos.length; i++) {
            PdfPCell celda = new PdfPCell(new Phrase(titulos[i], CABECERA));
            celda.setBackgroundColor(AZUL);
            celda.setBorder(Rectangle.NO_BORDER);
            celda.setPadding(6);
            celda.setHorizontalAlignment(i >= 2 ? Element.ALIGN_RIGHT : Element.ALIGN_LEFT);
            tabla.addCell(celda);
        }
        boolean par = false;
        for (LineaPedido linea : pedido.getLineas()) {
            Color fondo = par ? FONDO : Color.WHITE;
            tabla.addCell(celdaLinea(linea.getProducto().getCodigo(), Element.ALIGN_LEFT, fondo));
            tabla.addCell(celdaLinea(linea.getProducto().getNombre(), Element.ALIGN_LEFT, fondo));
            tabla.addCell(celdaLinea(String.valueOf(linea.getCantidad()), Element.ALIGN_RIGHT, fondo));
            tabla.addCell(celdaLinea(euros(linea.getPrecioUnitario()), Element.ALIGN_RIGHT, fondo));
            tabla.addCell(celdaLinea(euros(linea.getImporte()), Element.ALIGN_RIGHT, fondo));
            par = !par;
        }
        return tabla;
    }

    private PdfPCell celdaLinea(String texto, int alineacion, Color fondo) {
        PdfPCell celda = new PdfPCell(new Phrase(texto, NORMAL));
        celda.setBorder(Rectangle.BOTTOM);
        celda.setBorderColor(LINEA);
        celda.setBackgroundColor(fondo);
        celda.setPadding(6);
        celda.setHorizontalAlignment(alineacion);
        return celda;
    }

    private PdfPTable totales(Pedido pedido) {
        PdfPTable exterior = tabla(new float[]{1.4f, 1});
        exterior.addCell(sinBorde());

        PdfPTable tabla = new PdfPTable(new float[]{1.3f, 1});
        tabla.setWidthPercentage(100);
        filaTotal(tabla, "Base imponible", euros(pedido.getBaseImponible()));
        filaTotal(tabla, "IVA " + porcentaje(pedido.getIvaPorcentaje()), euros(pedido.getImporteIva()));
        PdfPCell etiqueta = new PdfPCell(new Phrase("Total", TOTAL));
        PdfPCell valor = new PdfPCell(new Phrase(euros(pedido.getTotal()), TOTAL));
        for (PdfPCell celda : List.of(etiqueta, valor)) {
            celda.setBorder(Rectangle.TOP);
            celda.setBorderColor(AZUL);
            celda.setBorderWidth(1.2f);
            celda.setPaddingTop(7);
            celda.setHorizontalAlignment(Element.ALIGN_RIGHT);
            tabla.addCell(celda);
        }
        PdfPCell derecha = sinBorde();
        derecha.addElement(tabla);
        exterior.addCell(derecha);
        return exterior;
    }

    private void filaTotal(PdfPTable tabla, String texto, String importe) {
        for (String valor : new String[]{texto, importe}) {
            PdfPCell celda = sinBorde();
            celda.setPhrase(new Phrase(valor, NORMAL));
            celda.setHorizontalAlignment(Element.ALIGN_RIGHT);
            celda.setPaddingBottom(4);
            tabla.addCell(celda);
        }
    }

    private static PdfPTable tabla(float[] anchos) {
        PdfPTable tabla = new PdfPTable(anchos);
        tabla.setWidthPercentage(100);
        return tabla;
    }

    private static PdfPCell sinBorde() {
        PdfPCell celda = new PdfPCell();
        celda.setBorder(Rectangle.NO_BORDER);
        celda.setPadding(2);
        return celda;
    }

    private static Paragraph espacio(float alto) {
        Paragraph parrafo = new Paragraph(new Chunk(" ", SUAVE));
        parrafo.setSpacingAfter(Math.max(0, alto - 10));
        return parrafo;
    }

    private static String euros(BigDecimal importe) {
        NumberFormat formato = NumberFormat.getCurrencyInstance(ES);
        // Espacio normal antes del símbolo: la fuente estándar del PDF no tiene el espacio estrecho
        return formato.format(importe).replace(' ', ' ').replace(' ', ' ');
    }

    private static String porcentaje(BigDecimal valor) {
        return valor.stripTrailingZeros().toPlainString().replace('.', ',') + " %";
    }

    private static String fecha(LocalDateTime fecha) {
        return fecha == null ? "-" : fecha.format(FECHA);
    }

    private static String fechaHora(LocalDateTime fecha) {
        return fecha == null ? "-" : fecha.format(FECHA_HORA);
    }

    private static boolean tieneTexto(String texto) {
        return texto != null && !texto.isBlank();
    }
}
