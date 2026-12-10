# VetStock Manager · Contrato de la API REST

Autenticación por **sesión HTTP** (cookie `JSESSIONID`). Todas las rutas `/api/**` requieren sesión salvo las públicas. El backend comprueba rol y pertenencia a la clínica.

Roles: `ADMIN` (administración: gestiona, ayuda a crear pedidos, no firma ni paga), `VETERINARIO` (firma solo los pedidos que tiene asignados), `AUXILIAR` (crea pedidos de su clínica, los deja pendientes de firma y puede pagarlos una vez firmados). La firma es simple, sin validez legal certificada.

HTTP: `200` OK · `201` creado · `400` regla de negocio/datos inválidos · `401` sin sesión · `403` sin permiso · `404` inexistente. Un fallo de integración Odoo puede devolver HTTP 200 con `exito: false`; la interfaz debe comprobar ambos.

## Sesión

| Método y ruta | Quién | Notas |
|---|---|---|
| `POST /api/auth/login` | público | FORMULARIO `application/x-www-form-urlencoded`, `username` y `password`; no JSON |
| `POST /api/auth/logout` | sesión | Cierra la sesión |
| `GET /api/auth/me` | sesión | Cuenta, rol y clínica; `clinicaActiva` es `false` si administración la ha desactivado y no existe para administración |

## Productos y stock

- `GET /api/productos?busqueda=&categoria=&soloBajoStock=` y `GET /api/productos/{id}`: sesión; stock disponible calculado en backend.
- `POST /api/productos`: ADMIN, `{codigo,nombre,descripcion,categoria,precio,stockInicial,stockMinimo}` → 201.
- `PUT /api/productos/{id}` y `PATCH /api/productos/{id}/activar` o `/desactivar`: ADMIN.
- `POST /api/stock/entrada` o `/salida`: ADMIN, `{productoId,cantidad,motivo}`. No permite retirar stock reservado.
- `GET /api/stock/movimientos?productoId=`: ADMIN.

## Clínicas y cuentas

- `GET /api/clinicas` y `POST /api/clinicas` `{nombre,direccion,telefono}`: ADMIN.
- `PUT /api/clinicas/{id}` `{nombre,direccion,telefono}`: ADMIN; el nombre sigue siendo único. En Odoo se actualiza el mismo contacto en el siguiente envío.
- `PATCH /api/clinicas/{id}/activa` `{activa}`: ADMIN. Desactivada, la clínica no crea pedidos ni los envía a firma (400); sus cuentas siguen entrando y los pedidos ya firmados o pagados continúan.
- `PUT /api/clinicas/{id}/responsable` `{veterinarioId}`: ADMIN; el veterinario debe pertenecer a la clínica.
- `GET /api/veterinarios`: ADMIN ve todos; el cliente autenticado ve los de su clínica.
- `POST /api/veterinarios` `{username,password,nombreCompleto,clinicaId,numeroColegiado,telefono}`: ADMIN.
- `GET /api/auxiliares` y `POST /api/auxiliares` `{username,password,nombreCompleto,clinicaId}`: ADMIN.
- `GET /api/usuarios`: ADMIN. Todas las cuentas con `rol`, `activo`, clínica, `numeroColegiado`, `responsableDeClinica` y `pedidosPorFirmar`. Nunca incluye la contraseña.
- `PUT /api/usuarios/{id}` `{nombreCompleto, telefono?, email?}`: ADMIN. Teléfono y email solo se guardan en veterinarios. Usuario, rol, clínica y colegiado no se cambian aquí porque identifican a la persona en pedidos y firmas.
- `PATCH /api/usuarios/{id}/activo` `{activo}`: ADMIN. **No borra nada**: la cuenta desactivada no puede iniciar sesión y la sesión que tuviera abierta responde 401 en la siguiente petición. 400 si es tu propia cuenta, el último administrador activo, el veterinario responsable de una clínica (asigna antes otro) o un veterinario con pedidos asignados que aún necesitan su firma.

## Pedidos

| Método y ruta | Quién | Reglas |
|---|---|---|
| `GET /api/pedidos?estado=&clinicaId=` | sesión | ADMIN todos; clientes solo su clínica |
| `GET /api/pedidos/{id}` | sesión | Acceso a clínica comprobado |
| `POST /api/pedidos` | ADMIN, VETERINARIO, AUXILIAR | `{observaciones (≤255),lineas:[{productoId,cantidad≥1}]}`; responsable automático para clientes. ADMIN añade `clinicaId` y `veterinarioId`. Precio calculado por backend; 201 BORRADOR |
| `PUT /api/pedidos/{id}/lineas` | creador o ADMIN | Solo BORRADOR; guarda `modificadoPorNombre` y `fechaModificacion` |
| `PATCH /api/pedidos/{id}/enviar-firma` | ADMIN o su clínica | Confirma el pedido, reserva stock, pasa a PENDIENTE_FIRMA |
| `PATCH /api/pedidos/{id}/firmar` | solo el VETERINARIO asignado al pedido (resto: 403); antes o después del pago; sustituye una firma no válida | `{tipoFirma:"DIBUJO"/"IMAGEN",imagenBase64,nombreArchivo?,confirmacion:true,numeroColegiado?}`. Solo en PENDIENTE_FIRMA → FIRMADO. Guarda firmante, fecha y copia inmutable; rechaza firma repetida |
| `GET /api/pedidos/{id}/firma` | ADMIN o su clínica | Responsable y firmante separados; colegiado identificativo opcional |
| `GET /api/pedidos/{id}/firma/imagen` | ADMIN o su clínica | Imagen PNG/JPG |
| `PATCH /api/pedidos/{id}/cancelar` | ADMIN o su clínica | Libera la reserva y guarda `motivoCancelacion`. Un pedido pagado no se cancela (nadie) |
| `GET /api/pedidos/{id}/repetir` | ADMIN o su clínica | Solo lectura: devuelve las líneas del pedido con `cantidadPropuesta` ajustada al stock disponible hoy y un `motivo` cuando es menor (sin stock, producto retirado). No crea pedido ni reserva stock; al crear el pedido nuevo el servidor vuelve a validar precios y stock |
| `GET /api/pedidos/plazo-reserva` | sesión | `{horas}`: duración de la reserva sin pago (72 por defecto), para la cuenta atrás de la interfaz |
| `GET /api/pagos?pedidoId={id}` | ADMIN o su clínica | Intentos de pago, del más reciente al más antiguo; un intento pendiente puede continuarse con su referencia |

Firma con ratón o imagen PNG/JPG de hasta 5 MB. `numeroColegiado` es opcional, debe coincidir si se informa y **no sustituye a la firma ni autentica**. 

`PedidoResponse` incluye `creadoPorNombre`, `modificadoPorNombre`, `fechaModificacion`, `motivoCancelacion`, `estadoFirma` (PENDIENTE/FIRMADO), `estadoPago` (PENDIENTE/PAGADO), `firmanteNombre`, `firmanteRol`, `veterinarioUsername`, `numeroColegiadoResponsable`, `odooId`, `odooSincronizacionPendiente` y `odooUltimoError`.

También devuelve `baseImponible`, `ivaPorcentaje`, `importeIva` y `moneda` (EUR). `total` es **base más IVA**, calculado por el backend. Los precios unitarios e importes de líneas son netos. Pedidos nuevos: IVA del 4% configurado para el prototipo, con redondeo por línea HALF_UP. Históricos anteriores a la migración 005: conservan 0% y el importe original. No se aceptan tasas ni importes calculados por el navegador. Ver `docs/iva-pedidos.md`.

`FirmaResponse` incluye responsable (`veterinarioNombre`, `veterinarioUsername`) separado de `firmanteNombre`, `firmanteUsername`, `firmanteRol`, `numeroColegiado`.

## Estados operativos, firma y pago

```text
BORRADOR → PENDIENTE_FIRMA → firma y pago en cualquier orden → LISTO_PREPARAR
LISTO_PREPARAR → EN_PREPARACION → PREPARADO (peso completo; crea los bultos calculados que falten) → EXPEDIDO (registros = calculados, todos en palet)
BORRADOR / PENDIENTE_FIRMA / FIRMADO sin pago → CANCELADO (manual o caducidad de 72 h)
Sin firma válida → CANCELADO por rechazo del veterinario asignado (pagado: devolucionPendiente = true)
```

Solo firma VÁLIDA (veterinario asignado + contenido actual) y pago completo habilitan la preparación; el stock físico solo se descuenta al expedir. CANCELADO es final.

Cada `PedidoResponse` de `GET /api/pedidos` y `GET /api/pedidos/{id}` incluye `autorizacion`:
`{firmaValida, motivoFirma, pagoCompleto, importePendiente, clasificacion, listoParaPreparar}`,
con `clasificacion` = `PAGADO_PENDIENTE_FIRMA` | `FIRMADO_Y_PAGADO` | `OTROS` (ver `docs/modelo-y-reglas.md`).

| Ruta | Quién | Notas |
|---|---|---|
| `PATCH /api/pedidos/{id}/rechazar` | solo el VETERINARIO asignado | `{motivo}` (1–200 caracteres). Solo si no lo ha firmado él. Cancela, libera stock y, si estaba pagado, `devolucionPendiente = true` |

## Pagos (adaptador de DEMOSTRACIÓN)

- `POST /api/pagos/{pedidoId}/iniciar`: solo usuarios de la clínica del pedido (ADMIN → 403); el pedido debe estar PENDIENTE_FIRMA o FIRMADO y sin pago confirmado (si no, 400). 201 `{referencia,importe,moneda,proveedor:"SIMULADO",urlSimulada}`. `importe` incluye IVA; `urlSimulada` usa `/pago-simulado/{referencia}`. Si ya existe un intento pendiente, retomarlo en esa ruta sin crear otro. Reintento tras fallo con referencia nueva.
- `POST /api/pagos/simulado/{referencia}` `{resultado:"CONFIRMADO"/"FALLADO"}`: con sesión de la clínica del pedido. Simula la página del banco y envía al webhook una notificación firmada; devuelve el estado REAL del pago. Se desactiva con `PAGOS_SIMULADO_ACTIVO=false`. No es una integración bancaria.
- `POST /api/pagos/notificacion` (webhook): sin sesión, autenticado con la cabecera `X-Firma-Notificacion` = Base64(HMAC-SHA256(`PAGOS_SECRETO_WEBHOOK`, cuerpo exacto)). Cuerpo `{referencia,importe,moneda,resultado}`. Firma ausente o mala → 403. Importe distinto del total o moneda distinta de EUR → intento FALLADO y 400. Ya resuelto → 200 sin efectos (idempotente). CONFIRMADO → pedido LISTO_PREPARAR y exportación a Odoo tras el commit.
- Los intentos PENDIENTES de más de 60 min pasan a FALLADO automáticamente.
- `GET /api/pagos?estado=`: ADMIN; con `pedidoId` también la propia clínica.

## Odoo / ERP

Rutas manuales solo ADMIN:

| Ruta | Función |
|---|---|
| `GET /api/odoo/estado` | Modo y contadores, incluido `pedidosPendientes` (pagados sin confirmar en Odoo) |
| `POST /api/odoo/probar-conexion` | Probar conexión |
| `POST /api/odoo/sincronizar/productos` | Crea/actualiza textos por código, sin duplicar |
| `POST /api/odoo/sincronizar/clientes` | Crea/actualiza contactos por ID guardado; acentos y responsable |
| `POST /api/odoo/pedidos/{id}/exportar` | Crea o actualiza pedido PAGADO, incluso por firmar; permite reintento y conserva ID |
| `POST /api/odoo/pedidos/reintentar-pendientes` | Reenvía hasta 20 pedidos pagados pendientes (los más antiguos). Devuelve `{revisados, enviados, fallidos, pendientes}` |
| `GET /api/odoo/log` | Últimas 50 operaciones |

El pago confirmado, la firma posterior y las transiciones de logística solicitan automáticamente actualizar Odoo después del commit local. El resumen del pedido en `sale.order.note` muestra «Por firmar»/«Firmado», responsable y firmante real/rol. Cuando el pedido está pagado y con firma válida se confirma en Odoo (`action_confirm`: presupuesto → pedido de venta), solo si estaba en presupuesto; no reactiva pedidos cancelados ni registra cobros reales. Referencia `client_order_ref=VSM-{id}`. El envío se hace **en segundo plano**: el evento se atiende después del commit (`@TransactionalEventListener(AFTER_COMMIT)`) en un único hilo `odoo-` con cola (`@Async`), así que la petición de pago, firma o logística responde sin esperar a Odoo; si la transacción se deshace no se envía nada. Las llamadas a Odoo van fuera de transacción y el resultado se guarda con UPDATE directos de las columnas de Odoo (sin subir `version`), para no bloquear filas ni provocar 409. Fallar Odoo no deshace pagos o firmas: el pedido queda `odooSincronizacionPendiente=true` con `odooUltimoError` y su línea en `odoo_log`. Los pendientes se reintentan solos cada `vetstock.odoo.reintento-ms` (5 min) y a mano desde el panel. Sin sincronización bidireccional.

## Logística, documentos, informes y dashboard

- ADMIN: `PATCH /api/pedidos/{id}/iniciar-preparacion`, `/preparar` (exige peso completo, asigna la salida habitual si el pedido no tiene y crea los bultos calculados que falten como `VSM-{id}-B{n}`; 400 sin salida posible, si falta algún peso o si sobran registros), `/expedir` (exige registros = calculados y todos en un palet); todas exigen firma y pago.
- ADMIN: `GET /api/bultos?pedidoId=&paletId=`, `POST /api/bultos` `{identificador,pedidoId}` (400 si falta algún peso o ya están todos los calculados; no en EXPEDIDO), `DELETE /api/bultos/{id}` (204; solo un sobrante sin palet de un pedido no expedido), `PATCH /api/bultos/{id}/quitar-palet` (saca el bulto de su palet; 400 si no está en ninguno o si el palet o el pedido están expedidos, o el pedido cancelado), `PATCH /api/bultos/{id}/asignar-palet` `{paletId}`.
- ADMIN: `PATCH /api/pedidos/{id}/salida` `{destinoId}`: salida manual; 400 si está EXPEDIDO/CANCELADO o si tiene bultos en un palet de otra salida.
- ADMIN: `PATCH /api/bultos/{id}/asignar-palet` exige que el palet tenga la misma salida que el pedido.
- ADMIN: `GET /api/palets`, `POST /api/palets` `{identificador,destinoId}`, `GET /api/palets/{id}` (con sus bultos), `PATCH /api/palets/{id}/expedir`. Expedir el palet registra la salida del camión y no mueve stock (el stock se descuenta al expedir cada pedido): 400 si el palet está vacío, si ya estaba expedido o si alguno de sus pedidos aún no está EXPEDIDO (el mensaje lista sus números). Un palet expedido no admite ni suelta bultos. Cada bulto del palet incluye `estadoPedido`.
- ADMIN: `GET /api/destinos`, `POST /api/destinos` y `PUT /api/destinos/{id}` `{codigo?,nombre}` (código único). Respuesta: `{id,codigo,nombre,etiqueta}`.
- ADMIN: `PUT /api/clinicas/{id}/salida-habitual` `{destinoId|null}`; no cambia pedidos ya preparados.
- Pedidos: `salidaId`, `salida`, `salidaManual`, `salidaAsignadaPor`, `fechaAsignacionSalida`, `salidaHabitualClinica`, `bultos` (registros), `pesoTotalKg`, `bultosCalculados` (null si faltan pesos), `productosSinPeso`, `productosSobreLimite` (una unidad de más de 25 kg), `direccionEntrega` y los datos de Odoo (`odooId`, `odooSincronizacionPendiente`, `odooUltimoError`) solo llegan con datos a ADMIN; a la clínica le llegan vacíos, también en `/api/dashboard`.
- Líneas de pedido: `cantidad` entre 1 y 9999.
- Productos: `pesoUnitarioKg` opcional (> 0, máx. 3 decimales). `stockInicial` solo es obligatorio al crear.
- ADMIN: `POST /api/pedidos/{id}/documentos`, multipart PDF ≤10 MB con `archivo` y `tipo` PEDIDO/FACTURA/ALBARAN.
- ADMIN o su clínica: `GET /api/pedidos/{id}/documentos`, `GET /api/documentos/{id}/descargar`.
- ADMIN o su clínica: `GET /api/pedidos/{id}/documentos-generados` devuelve la factura y la hoja de pedido (lista vacía hasta que el pedido está pagado y con firma válida); `GET /api/pedidos/{id}/documentos-generados/factura` y `.../pedido` descargan el PDF, generado en el servidor con los importes del pedido (400 si aún no está pagado y firmado). Sin datos de logística interna. Emisor de la factura: variables `EMPRESA_NOMBRE`, `EMPRESA_NIF`, `EMPRESA_DIRECCION`, `EMPRESA_EMAIL`.
- ADMIN: `GET /api/informes/productos-top?limite=10`, `/pedidos-por-mes`, `/stock-bajo`, `/pendientes`, `/tiempos`, `/destinos`.
- Sesión: `GET /api/dashboard`, datos según rol.
- ADMIN: `GET /api/dashboard/kpis`: `porFirmar`, `pagadosPendientesFirma`, `pendientesPago`, `listosPreparar` (mismo criterio que la lista de pedidos), `enPreparacion`, `preparados`, `expedidos30Dias`, `stockCritico` (productos activos con disponible ≤ mínimo), `reservasPorCaducar` (las que vencen en menos de 24 h, con `caducaEl`), `volumenPorSalida` y `volumenPorClinica` (`{nombre,pedidos,importe}` sin borradores ni cancelados) y `horasCaducidadReserva`.

## Solicitudes de alta

Detalle en `docs/solicitudes-alta.md`.

| Método y ruta | Acceso | Qué hace |
|---|---|---|
| `POST /api/publico/solicitudes-alta` | Público, con límite por IP | multipart: `datos` (JSON) y `documento` (JPG o PNG, hasta 5 MB). Guarda las dos cosas en una transacción y devuelve `{referencia}` |
| `POST /api/publico/activacion` | Público, con límite por IP | `{token, contrasena}`: activa la cuenta y devuelve `{usuario}` |
| `POST /api/integracion/odoo/solicitudes/decision` | Firma HMAC en `X-Firma-Odoo` | `{referencia, decision, revisor, observaciones, marcaTiempo}`. `decision`: `ACEPTAR_DOCUMENTO` (con `documentoId`), `AUTORIZAR_EXCEPCION` (con motivo), `APROBAR` (exige el documento aceptado o una excepción), `RECHAZAR` (con motivo) o `REQUIERE_INFORMACION` |
| `GET /api/solicitudes-alta` | ADMIN | Lista las solicitudes |
| `POST /api/solicitudes-alta/{id}/reintentar` | ADMIN | Reenvía a Odoo y continúa el alta pendiente, sin duplicar |
| `GET /api/solicitudes-alta/{id}/documento` | ADMIN | Imagen del documento vigente (`no-store`, `nosniff`) |
| `POST /api/solicitudes-alta/{id}/documento` | ADMIN | Sustituye el documento (multipart `documento`); conserva el anterior y reinicia su revisión |
| `POST /api/solicitudes-alta/{id}/activacion` | ADMIN | Genera el enlace; el token solo se devuelve en esta respuesta |

## Asistente VetStock (sin IA)

Preguntas guiadas con respuestas calculadas en el servidor a partir de los datos reales. No usa
inteligencia artificial: el texto sale de plantillas fijas y las cifras de consultas a la base de
datos con las mismas reglas que el resto de la aplicación (`AutorizacionPedido`).

| Ruta | Quién | Qué hace |
|---|---|---|
| `GET /api/asistente/preguntas` | Cualquier usuario con sesión | Preguntas disponibles para su rol: `[{id, texto, tipo: DATOS\|GUIA}]` |
| `GET /api/asistente/respuestas/{id}` | Cualquier usuario con sesión | `{pregunta, resumen, elementos:[{titulo, detalle, enlace}], total, verTodo:{texto,a}\|null}`. Hasta 10 elementos; `total` dice cuántos hay |

- Una pregunta de otro rol o inexistente responde **404** (no se revela que existe); sin sesión, 401.
- Clínica (veterinario y auxiliar): solo pedidos de su clínica, enlaces a `/pedidos/{id}` y nunca
  logística interna (salidas, bultos, palets). El veterinario ve «¿Qué pedidos esperan mi firma?»
  (solo los asignados a él); el auxiliar, los que esperan la firma del veterinario.
- Administración: todas las clínicas, listos para preparar, pagados sin firma válida, stock crítico,
  palets que ya se pueden expedir y pedidos pendientes de enviar a Odoo.
