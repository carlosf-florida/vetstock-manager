// Instalación como aplicación (PWA) en ordenador y tablet.
// Chrome y Edge lanzan «beforeinstallprompt» una sola vez y muy pronto, así que se captura aquí,
// al cargar la página, y se guarda para cuando la persona pulse «Instalar».
import { useEffect, useState } from 'react'

let aviso = null
const suscriptores = new Set()
const avisar = () => suscriptores.forEach((f) => f())

export function iniciarPwa() {
  window.addEventListener('beforeinstallprompt', (evento) => {
    evento.preventDefault()
    aviso = evento
    avisar()
  })
  window.addEventListener('appinstalled', () => { aviso = null; avisar() })
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* sin PWA, la web sigue funcionando */ })
    })
  }
}

function yaInstalada() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
}

/** Estado de la instalación: { instalada, disponible, instalar() }. */
export function useInstalacionPwa() {
  const [, refrescar] = useState(0)
  useEffect(() => {
    const f = () => refrescar((n) => n + 1)
    suscriptores.add(f)
    return () => suscriptores.delete(f)
  }, [])

  async function instalar() {
    if (!aviso) return false
    aviso.prompt()
    const { outcome } = await aviso.userChoice
    aviso = null
    avisar()
    return outcome === 'accepted'
  }

  return { instalada: yaInstalada(), disponible: Boolean(aviso), instalar }
}
