package es.florida.vet.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/**
 * Tareas en segundo plano. Solo hay una: enviar a Odoo los pedidos que han cambiado.
 *
 * Un único hilo con cola: los envíos salen de uno en uno y en orden, sin saturar Odoo.
 * Si la cola se llenara, el envío se descarta sin error para el usuario: el pedido ya
 * quedó marcado como «pendiente de sincronizar» y la revisión periódica lo reintenta.
 */
@Configuration
@EnableAsync
public class AsyncConfig {

    private static final Logger log = LoggerFactory.getLogger(AsyncConfig.class);
    public static final String EJECUTOR_ODOO = "odooExecutor";

    @Bean(name = EJECUTOR_ODOO)
    public ThreadPoolTaskExecutor odooExecutor(@Value("${vetstock.odoo.cola-maxima:500}") int colaMaxima) {
        ThreadPoolTaskExecutor ejecutor = new ThreadPoolTaskExecutor();
        ejecutor.setCorePoolSize(1);
        ejecutor.setMaxPoolSize(1);
        ejecutor.setQueueCapacity(colaMaxima);
        ejecutor.setThreadNamePrefix("odoo-");
        ejecutor.setRejectedExecutionHandler((tarea, pool) ->
                log.warn("Cola de envíos a Odoo llena: el pedido queda pendiente y se reintentará"));
        // Al parar la aplicación se terminan los envíos en curso (máximo 20 s)
        ejecutor.setWaitForTasksToCompleteOnShutdown(true);
        ejecutor.setAwaitTerminationSeconds(20);
        ejecutor.initialize();
        return ejecutor;
    }
}
