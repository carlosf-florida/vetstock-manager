package es.florida.vet.controller;

import es.florida.vet.dto.RespuestaAsistente;
import es.florida.vet.service.AsistenteService;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Asistente VetStock (sin IA). Cualquier usuario con sesión puede usarlo; qué preguntas ve y qué
 * datos recibe lo decide AsistenteService según su rol y su clínica.
 */
@RestController
@RequestMapping("/api/asistente")
public class AsistenteController {

    private final AsistenteService asistenteService;

    public AsistenteController(AsistenteService asistenteService) {
        this.asistenteService = asistenteService;
    }

    @GetMapping("/preguntas")
    public List<RespuestaAsistente.Pregunta> preguntas(Authentication auth) {
        return asistenteService.preguntas(auth.getName());
    }

    @GetMapping("/respuestas/{preguntaId}")
    public RespuestaAsistente responder(@PathVariable String preguntaId, Authentication auth) {
        return asistenteService.responder(auth.getName(), preguntaId);
    }
}
