package es.florida.vet.dto;

import java.util.List;

/**
 * Respuesta del asistente VetStock. No la escribe una IA: el texto sale de plantillas fijas y los
 * datos de consultas a la base de datos con los permisos de quien pregunta.
 *
 * @param pregunta  texto de la pregunta respondida
 * @param resumen   frase con la respuesta (incluye el total aunque la lista se recorte)
 * @param elementos hasta 10 casos concretos, cada uno con un enlace a su pantalla
 * @param total     número total de casos encontrados
 * @param verTodo   enlace a la lista completa, o null si no hace falta
 */
public record RespuestaAsistente(String pregunta, String resumen, List<Elemento> elementos, int total, Enlace verTodo) {

    /** Un caso concreto: un pedido, un producto, un palet… */
    public record Elemento(String titulo, String detalle, String enlace) {
    }

    public record Enlace(String texto, String a) {
    }

    /** Una pregunta disponible para el rol actual. tipo = DATOS (consulta) o GUIA (explicación fija). */
    public record Pregunta(String id, String texto, String tipo) {
    }
}
