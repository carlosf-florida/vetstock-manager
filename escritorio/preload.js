// Puente mínimo entre las páginas y Electron (contextIsolation activo: la web no ve Node).
// Las dos acciones solo las acepta main.js si vienen de la pantalla local de la app.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('vetstockEscritorio', {
  esEscritorio: true,
  guardarServidor: (url) => ipcRenderer.invoke('vetstock:guardar-servidor', url),
  reintentar: () => ipcRenderer.invoke('vetstock:reintentar'),
})
