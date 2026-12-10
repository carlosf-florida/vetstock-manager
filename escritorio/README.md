# VetStock Almacén (aplicación de escritorio)

Aplicación para Windows hecha con **Electron** para el personal de la distribuidora. Abre el panel de administración de VetStock en su propia ventana y añade lo que un navegador no da:

| Función | Cómo funciona |
|---|---|
| **Aviso de pedidos nuevos** | Cada minuto consulta `GET /api/pedidos?estado=LISTO_PREPARAR` con la sesión de la ventana. Si aparece un pedido nuevo (firmado y pagado), muestra una notificación de Windows; al pulsarla, abre ese pedido. El título de la ventana indica cuántos hay por preparar. |
| **Etiquetas de bultos** | Con un pedido abierto, **Archivo › Imprimir etiquetas de bultos** (Ctrl+Mayús+E) imprime una etiqueta de 100 × 70 mm por bulto: identificador, «bulto N de M», clínica, dirección y salida. |
| **Etiquetas en PDF** | **Archivo › Guardar etiquetas en PDF** (Ctrl+Mayús+G) guarda las mismas etiquetas en un PDF, por si no hay impresora de etiquetas. Con la variable de entorno `VETSTOCK_CARPETA_PDF` se guardan sin preguntar (pruebas automáticas). |
| **Sin conexión** | Si el servidor no responde, aparece una pantalla propia con **Reintentar** y la dirección del servidor. |
| **Servidor configurable** | **Archivo › Servidor…**: `http://localhost:5173` en local o la dirección de Netlify en la nube. Se guarda en `config.json` dentro de la carpeta de datos de la app. |

Las reglas de negocio siguen en el backend: la app usa la misma API, la misma sesión y los mismos permisos que la web. Sin sesión de administración, no recibe pedidos ni avisa.

## Comprobado de punta a punta (2026-12-10)

1. Una clínica crea un pedido, lo envía a firma y lo paga con la pasarela de pruebas; el veterinario lo firma.
2. A los 24 s la app muestra el aviso «Pedido #30 listo para preparar» y el título pasa a «(3 por preparar)».
3. Administración lo prepara: el servidor crea 2 bultos por el peso (27,2 kg).
4. Con el pedido abierto, Ctrl+Mayús+G guarda un PDF con 2 etiquetas de 100 × 70 mm («Bulto 1 de 2», clínica, dirección y salida).

## Seguridad

- La web se carga con `contextIsolation`, `sandbox` y sin `nodeIntegration`: el código de la página no puede usar Node ni el sistema de archivos.
- `preload.js` solo expone tres cosas (`esEscritorio`, `guardarServidor`, `reintentar`), y `main.js` rechaza las dos acciones si no vienen de la pantalla local de la app. Comprobado: desde la web, `guardarServidor` responde «No permitido».
- Solo se navega dentro del servidor configurado. Cualquier otro enlace se abre en el navegador del sistema.
- La pantalla local tiene una política de seguridad de contenido (CSP) que solo permite sus propios archivos.

## Ejecutar en desarrollo

Requiere Node 20 o superior y VetStock arrancado (`docker compose up -d` en la raíz).

```powershell
cd escritorio
npm install
npm start
```

Si `npm install` no descarga el binario de Electron (npm 11 puede bloquear los scripts de instalación), ejecuta `node node_modules/electron/install.js`.

## Generar el instalador

```powershell
cd escritorio
npm run dist
```

Crea `escritorio/dist/VetStock Almacén Setup 1.0.0.exe`. No está firmado digitalmente, así que Windows SmartScreen avisará la primera vez («Más información › Ejecutar de todas formas»).

## Archivos

| Archivo | Qué hace |
|---|---|
| `main.js` | Proceso principal: ventana, menú, avisos, impresión y configuración |
| `preload.js` | Puente mínimo entre la página y Electron |
| `etiquetas.js` | HTML de las etiquetas (texto escapado) |
| `pantallas/sin-conexion.*` | Pantalla local de sin conexión y de cambio de servidor |
| `build/icon.png` | Icono (el mismo de la PWA) |
