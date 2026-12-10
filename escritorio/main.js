// VetStock Almacén: aplicación de escritorio (Electron) para el personal de la distribuidora.
// Abre el panel de administración de la web y añade lo que un navegador no da:
//  - aviso nativo de Windows cuando hay un pedido nuevo listo para preparar,
//  - impresión de etiquetas de bultos del pedido abierto,
//  - pantalla propia si el servidor no responde, con la dirección del servidor configurable.
// La lógica de negocio sigue en el backend: la app usa la misma API y la misma sesión que la web.
const { app, BrowserWindow, Menu, Notification, dialog, ipcMain, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { htmlEtiquetas } = require('./etiquetas.js')

const SERVIDOR_POR_DEFECTO = 'http://localhost:5173'
const INTERVALO_AVISOS_MS = 60_000

let ventana = null
let pedidosAvisados = null // ids ya vistos: la primera consulta no avisa de lo que ya había

// ---------- Configuración (solo la dirección del servidor) ----------
const rutaConfig = () => path.join(app.getPath('userData'), 'config.json')

function leerServidor() {
  try {
    const { servidor } = JSON.parse(fs.readFileSync(rutaConfig(), 'utf8'))
    return normalizarServidor(servidor) || SERVIDOR_POR_DEFECTO
  } catch {
    return SERVIDOR_POR_DEFECTO
  }
}

/** Acepta solo http(s) y se queda con el origen (sin rutas ni parámetros). */
function normalizarServidor(texto) {
  try {
    const url = new URL(String(texto).trim())
    return ['http:', 'https:'].includes(url.protocol) ? url.origin : null
  } catch {
    return null
  }
}

function guardarServidor(servidor) {
  fs.mkdirSync(path.dirname(rutaConfig()), { recursive: true })
  fs.writeFileSync(rutaConfig(), JSON.stringify({ servidor }, null, 2))
}

// ---------- Ventana ----------
function crearVentana() {
  ventana = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: 'VetStock Almacén',
    icon: path.join(__dirname, 'build', 'icon.png'),
    backgroundColor: '#f2f5f7',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  ventana.once('ready-to-show', () => ventana.show())
  // El título lo pone la app (con los pedidos por preparar), no cada página de la web
  ventana.on('page-title-updated', (e) => e.preventDefault())

  // Solo se navega dentro del servidor de VetStock; cualquier otro enlace se abre en el navegador
  ventana.webContents.setWindowOpenHandler(({ url }) => {
    abrirFuera(url)
    return { action: 'deny' }
  })
  ventana.webContents.on('will-navigate', (evento, url) => {
    if (url.startsWith('file:')) return
    if (new URL(url).origin !== leerServidor()) {
      evento.preventDefault()
      abrirFuera(url)
    }
  })

  // Sin conexión con el servidor: pantalla local con reintento y cambio de dirección
  ventana.webContents.on('did-fail-load', (_e, codigo, _desc, url, principal) => {
    if (!principal || codigo === -3) return // -3 = navegación cancelada, no es un fallo
    ventana.loadFile(path.join(__dirname, 'pantallas', 'sin-conexion.html'), { query: { servidor: leerServidor(), url } })
  })

  cargarPanel()
}

function cargarPanel() {
  ventana.loadURL(`${leerServidor()}/admin`)
}

function abrirFuera(url) {
  if (/^https?:\/\//.test(url)) shell.openExternal(url)
}

// ---------- Avisos de pedidos listos para preparar ----------
async function consultarPedidosListos() {
  if (!ventana || ventana.isDestroyed()) return
  try {
    // Usa la sesión (cookie) de la propia ventana: sin sesión de administración, el servidor responde 401/403
    const res = await ventana.webContents.session.fetch(`${leerServidor()}/api/pedidos?estado=LISTO_PREPARAR`, { headers: { Accept: 'application/json' } })
    if (!res.ok) return
    const pedidos = await res.json()
    if (!Array.isArray(pedidos)) return
    const ids = new Set(pedidos.map((p) => p.id))
    if (pedidosAvisados) {
      pedidos.filter((p) => !pedidosAvisados.has(p.id)).forEach(avisar)
    }
    pedidosAvisados = ids
    ventana.setTitle(ids.size ? `VetStock Almacén (${ids.size} por preparar)` : 'VetStock Almacén')
  } catch {
    // Sin conexión: se vuelve a intentar en la siguiente vuelta
  }
}

function avisar(pedido) {
  if (!Notification.isSupported()) return
  const aviso = new Notification({
    title: `Pedido #${pedido.id} listo para preparar`,
    body: `${pedido.clinicaNombre || 'Clínica'}: firmado y pagado.`,
    icon: path.join(__dirname, 'build', 'icon.png'),
  })
  aviso.on('click', () => {
    if (ventana.isMinimized()) ventana.restore()
    ventana.focus()
    ventana.loadURL(`${leerServidor()}/admin/pedidos/${pedido.id}`)
  })
  aviso.show()
  console.log(`[aviso] Pedido #${pedido.id} listo para preparar (${pedido.clinicaNombre || 'clínica'})`)
}

// ---------- Impresión de etiquetas ----------
/** Id del pedido abierto en la ventana (/admin/pedidos/27), o null. */
function pedidoAbierto() {
  try {
    const m = new URL(ventana.webContents.getURL()).pathname.match(/^\/admin\/pedidos\/(\d+)/)
    return m ? Number(m[1]) : null
  } catch {
    return null
  }
}

/** modo 'imprimir' abre el diálogo de impresión; modo 'pdf' guarda un PDF (sin impresora de etiquetas). */
async function imprimirEtiquetas(modo = 'imprimir') {
  const id = pedidoAbierto()
  if (!id) {
    dialog.showMessageBox(ventana, { type: 'info', title: 'Etiquetas de bultos', message: 'Abre primero un pedido en Administración › Pedidos.', detail: 'Las etiquetas se imprimen para los bultos del pedido que tengas abierto.' })
    return
  }
  try {
    const sesion = ventana.webContents.session
    const servidor = leerServidor()
    const [resPedido, resBultos] = await Promise.all([
      sesion.fetch(`${servidor}/api/pedidos/${id}`, { headers: { Accept: 'application/json' } }),
      sesion.fetch(`${servidor}/api/bultos?pedidoId=${id}`, { headers: { Accept: 'application/json' } }),
    ])
    if (!resPedido.ok || !resBultos.ok) throw new Error('El servidor no ha devuelto el pedido o sus bultos (¿sesión de administración caducada?).')
    const pedido = await resPedido.json()
    const bultos = await resBultos.json()
    if (!bultos.length) {
      dialog.showMessageBox(ventana, { type: 'info', title: 'Etiquetas de bultos', message: `El pedido #${id} todavía no tiene bultos registrados.` })
      return
    }
    // Ventana oculta con las etiquetas en HTML
    const hoja = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
    await hoja.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(htmlEtiquetas(pedido, bultos)))
    if (modo === 'pdf') {
      const destino = await rutaPdf(`etiquetas-pedido-${id}.pdf`)
      if (destino) {
        // preferCSSPageSize: usa el tamaño de etiqueta de @page (100 × 70 mm)
        fs.writeFileSync(destino, await hoja.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true }))
        console.log(`[etiquetas] ${bultos.length} etiquetas del pedido #${id} guardadas en ${destino}`)
      }
      hoja.destroy()
    } else {
      hoja.webContents.print({ printBackground: true }, () => hoja.destroy())
    }
  } catch (err) {
    dialog.showErrorBox('No se pudieron imprimir las etiquetas', err.message)
  }
}

/**
 * Dónde guardar el PDF. Con la variable VETSTOCK_CARPETA_PDF (pruebas automáticas) se guarda allí
 * sin preguntar; si no, el usuario elige con el diálogo de Windows.
 */
async function rutaPdf(nombre) {
  if (process.env.VETSTOCK_CARPETA_PDF) return path.join(process.env.VETSTOCK_CARPETA_PDF, nombre)
  const { canceled, filePath } = await dialog.showSaveDialog(ventana, {
    title: 'Guardar etiquetas en PDF',
    defaultPath: path.join(app.getPath('documents'), nombre),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  })
  return canceled ? null : filePath
}

// ---------- Menú ----------
function crearMenu() {
  const plantilla = [
    {
      label: 'Archivo',
      submenu: [
        { label: 'Imprimir página…', accelerator: 'CmdOrCtrl+P', click: () => ventana.webContents.print() },
        { label: 'Imprimir etiquetas de bultos…', accelerator: 'CmdOrCtrl+Shift+E', click: () => imprimirEtiquetas('imprimir') },
        { label: 'Guardar etiquetas en PDF…', accelerator: 'CmdOrCtrl+Shift+G', click: () => imprimirEtiquetas('pdf') },
        { type: 'separator' },
        { label: 'Servidor…', click: () => ventana.loadFile(path.join(__dirname, 'pantallas', 'sin-conexion.html'), { query: { servidor: leerServidor(), configurar: '1' } }) },
        { type: 'separator' },
        { role: 'quit', label: 'Salir' },
      ],
    },
    {
      label: 'Ver',
      submenu: [
        { label: 'Panel de administración', accelerator: 'CmdOrCtrl+H', click: cargarPanel },
        { role: 'reload', label: 'Recargar' },
        { type: 'separator' },
        { role: 'zoomIn', label: 'Ampliar' },
        { role: 'zoomOut', label: 'Reducir' },
        { role: 'resetZoom', label: 'Tamaño normal' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Pantalla completa' },
        ...(app.isPackaged ? [] : [{ role: 'toggleDevTools', label: 'Herramientas de desarrollo' }]),
      ],
    },
    {
      label: 'Ayuda',
      submenu: [{
        label: 'Acerca de VetStock Almacén',
        click: () => dialog.showMessageBox(ventana, {
          type: 'info',
          title: 'VetStock Almacén',
          message: `VetStock Almacén ${app.getVersion()}`,
          detail: `Servidor: ${leerServidor()}\nAvisa de los pedidos listos para preparar y imprime etiquetas de bultos.`,
        }),
      }],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(plantilla))
}

// ---------- Mensajes de la pantalla local (sin conexión / servidor) ----------
// Solo se aceptan desde páginas locales de la app, nunca desde la web cargada.
const desdePantallaLocal = (evento) => evento.senderFrame?.url.startsWith('file:')

ipcMain.handle('vetstock:guardar-servidor', (evento, texto) => {
  if (!desdePantallaLocal(evento)) return { ok: false, error: 'No permitido' }
  const servidor = normalizarServidor(texto)
  if (!servidor) return { ok: false, error: 'Escribe una dirección que empiece por http:// o https://' }
  guardarServidor(servidor)
  pedidosAvisados = null
  cargarPanel()
  return { ok: true }
})

ipcMain.handle('vetstock:reintentar', (evento) => {
  if (desdePantallaLocal(evento)) cargarPanel()
})

// ---------- Arranque ----------
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!ventana) return
    if (ventana.isMinimized()) ventana.restore()
    ventana.focus()
  })
  app.setAppUserModelId('es.florida.vetstock.almacen') // necesario para las notificaciones en Windows
  app.whenReady().then(() => {
    crearMenu()
    crearVentana()
    setInterval(consultarPedidosListos, INTERVALO_AVISOS_MS)
    ventana.webContents.on('did-finish-load', consultarPedidosListos)
  })
  app.on('window-all-closed', () => app.quit())
}
