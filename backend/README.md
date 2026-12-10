# Backend · API REST (Spring Boot)

API REST de VetStock Manager: aquí vive TODA la lógica de negocio (importes, stock, permisos, estados, pagos). El frontend React solo es la vista.

## Arrancar

```bash
./mvnw spring-boot:run        # puerto 8080
```

Requiere MySQL cargado (ver [`../database/README.md`](../database/README.md)). Configuración por variables de entorno (ver `../.env.example`): `DB_URL`, `DB_USER`, `DB_PASSWORD`, `PAGOS_SECRETO_WEBHOOK`, `RESERVAS_HORAS_CADUCIDAD`...

## Pruebas

```bash
./mvnw test                   # 141 pruebas
```

Las de integración usan una base MySQL aparte, `vetstock_test`, que se borra y se vuelve a crear en cada clase de prueba (`BaseDatosPruebas`); nunca tocan la base de la demo. Necesitan el MySQL de Docker encendido en `localhost:3306`. Mientras corren, las tareas programadas están desactivadas y cada prueba espera a que termine el envío a Odoo en segundo plano (`IntegracionBase`).

## Documentación de la API

- **[API.md](API.md)** — contrato completo: cada endpoint, quién puede llamarlo, cuerpos y reglas de negocio.

## Estructura

```
src/main/java/es/florida/vet
├── config/        Seguridad (Spring Security: roles, login, CORS)
├── controller/    Controladores REST (uno por módulo funcional)
├── dto/            Objetos de entrada/salida con validación
├── entity/        Entidades JPA (mapean las tablas de MySQL)
├── enums/         Rol, estados del pedido, tipos...
├── exception/     Excepciones de negocio + manejador global
├── odoo/          Integración con el ERP Odoo (patrón adaptador)
├── repository/    Acceso a datos (Spring Data JPA)
├── service/       Reglas de negocio (el corazón del sistema)
└── util/          BCrypt, fechas
```

## Puntos clave

- **Máquina de estados** del pedido en `enums/EstadoPedido.java` (`puedePasarA`); los servicios no pueden saltarse transiciones.
- **Reserva de stock atómica** al enviar a firma y **descuento único** al expedir (SQL condicionado en transacción).
- **Firma** solo del veterinario asignado, con copia inmutable JSON del pedido. **Firma y pago en cualquier orden**: el pedido pasa a `LISTO_PREPARAR` cuando tiene las dos cosas.
- **Reservas que caducan**: si un pedido enviado a firma no se paga en 72 h, `ReservaCaducidadTask` lo cancela y devuelve el stock (respeta los pagos en curso).
- **Clínica desactivada**: no crea pedidos ni los envía a firma (`PedidoService.CLINICA_DESACTIVADA`); sus cuentas siguen entrando y `/api/auth/me` devuelve `clinicaActiva`.
- **Logística interna**: bultos, palets y salidas en `LogisticaService`; solo administración ve esos datos.
- **Pagos con patrón adaptador**: `service/PagoService.java` habla con un proveedor SIMULADO; la notificación es un webhook autenticado con HMAC-SHA256, idempotente y con bloqueo del pago (ver `docs/firma-y-pagos.md`). Sustituir por Redsys = reescribir solo ese adaptador.
- **Odoo con patrón adaptador**: `odoo/OdooConnector` con dos implementaciones (`SIMULADO` en memoria y `REAL` por JSON-RPC contra un servidor Odoo 18, seleccionables con `vetstock.odoo.modo`). Sincroniza catálogo y clínicas y envía cada pedido **pagado** como `sale.order`; después lo actualiza con la firma, el estado y la logística. El envío va **en segundo plano** después del commit (`PedidoOdooEventListener`), así que el usuario no espera a Odoo; si falla, el pedido queda «pendiente de sincronizar» y `OdooReintentoService` lo reintenta cada pocos minutos. Deja traza en `odoo_log`.
- **Asistente** sin IA: `AsistenteService` responde preguntas fijas con consultas reales y los permisos de cada rol.
- **Seguridad en dos capas**: roles por URL (SecurityConfig) + pertenencia a la clínica (servicios). BCrypt para contraseñas. CSRF desactivado (simplificación académica declarada).
