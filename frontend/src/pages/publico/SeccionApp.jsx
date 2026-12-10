import { useState } from 'react'
import { CircleCheck, Download, Laptop, MonitorDown, Smartphone, Tablet } from 'lucide-react'
import { Modal } from '../../components/ui/Superpuesto.jsx'
import { useInstalacionPwa } from '../../pwa.js'

const RUTA_APK = '/descargas/vetstock-android.apk'

/** Comprueba que el APK existe de verdad: el servidor devuelve la portada (HTML) si falta. */
async function apkPublicado() {
  try {
    const res = await fetch(RUTA_APK, { method: 'HEAD', cache: 'no-store' })
    const tipo = res.headers.get('content-type') || ''
    return res.ok && !tipo.includes('text/html')
  } catch {
    return false
  }
}

function descargarApk() {
  const enlace = document.createElement('a')
  enlace.href = RUTA_APK
  enlace.download = 'vetstock-android.apk'
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
}

/**
 * Sección de la web pública para llevar VetStock al móvil, la tablet o el ordenador:
 * app Android (APK) e instalación de la web como aplicación (PWA).
 */
export default function SeccionApp() {
  const pwa = useInstalacionPwa()
  const [comprobando, setComprobando] = useState(false)
  const [guiaApk, setGuiaApk] = useState(false)
  const [guiaPwa, setGuiaPwa] = useState(false)

  async function pulsarAndroid() {
    setComprobando(true)
    const hay = await apkPublicado()
    setComprobando(false)
    if (hay) descargarApk()
    else setGuiaApk(true)
  }

  async function pulsarInstalar() {
    if (pwa.disponible) await pwa.instalar()
    else setGuiaPwa(true)
  }

  return (
    <section id="app" className="pub-seccion pub-app" aria-labelledby="pub-app-titulo">
      <div className="pub-ancho">
        <h2 id="pub-app-titulo">En el móvil, la tablet o el ordenador</h2>
        <p className="pub-intro">El mismo pedido, la misma firma y las mismas reglas, desde el dispositivo que tengas a mano.</p>

        <div className="pub-app-opciones">
          <article className="pub-app-tarjeta">
            <div className="pub-app-iconos" aria-hidden="true"><Smartphone size={22} /><Tablet size={22} /></div>
            <h3>App para Android</h3>
            <p>Para auxiliares y veterinarios de la clínica: catálogo, carrito, pedidos y firma con el dedo.
              El pago se hace desde el portal web.</p>
            <p className="pub-app-detalle">Android 8 o superior, en móvil o tablet.</p>
            <button type="button" className="btn btn-primario" onClick={pulsarAndroid} disabled={comprobando}>
              <Download size={17} aria-hidden="true" /> {comprobando ? 'Comprobando…' : 'Descargar para Android'}
            </button>
          </article>

          <article className="pub-app-tarjeta">
            <div className="pub-app-iconos" aria-hidden="true"><Laptop size={22} /><Tablet size={22} /></div>
            <h3>Aplicación de escritorio y tablet</h3>
            <p>Instala el portal como una aplicación: se abre en su propia ventana, con su icono, y tiene todas las funciones
              de la web, también el pago y la administración.</p>
            <p className="pub-app-detalle">Chrome o Edge en Windows, macOS, Linux, Android y ChromeOS. Safari en iPad.</p>
            {pwa.instalada ? (
              <p className="pub-app-hecho"><CircleCheck size={17} aria-hidden="true" /> Ya la estás usando como aplicación.</p>
            ) : (
              <button type="button" className="btn btn-oscuro" onClick={pulsarInstalar}>
                <MonitorDown size={17} aria-hidden="true" /> Instalar en este dispositivo
              </button>
            )}
          </article>
        </div>
      </div>

      <Modal abierto={guiaApk} titulo="App para Android" onCerrar={() => setGuiaApk(false)}
        pie={<button type="button" className="btn btn-primario" onClick={() => setGuiaApk(false)}>Entendido</button>}>
        <p>La descarga directa todavía no está disponible en este servidor. Pide el archivo de instalación a la distribuidora
          y, cuando lo tengas:</p>
        <ol className="pub-app-pasos">
          <li>Ábrelo en el móvil o la tablet. Si Android lo pide, permite instalar aplicaciones de esa fuente.</li>
          <li>Entra con el mismo usuario y contraseña que usas en el portal.</li>
        </ol>
        <p className="texto-suave">Mientras tanto, puedes instalar el portal como aplicación desde Chrome.</p>
      </Modal>

      <Modal abierto={guiaPwa} titulo="Instalar VetStock Manager" onCerrar={() => setGuiaPwa(false)}
        pie={<button type="button" className="btn btn-primario" onClick={() => setGuiaPwa(false)}>Entendido</button>}>
        <p>Tu navegador no ha ofrecido la instalación automática. Puedes hacerlo en dos pasos:</p>
        <h3 className="pub-app-subtitulo">Chrome o Edge (ordenador, tablet Android)</h3>
        <ol className="pub-app-pasos">
          <li>Abre el menú del navegador (los tres puntos de arriba a la derecha).</li>
          <li>Elige «Instalar VetStock Manager» (en Edge: «Aplicaciones», «Instalar este sitio como una aplicación»).</li>
        </ol>
        <h3 className="pub-app-subtitulo">Safari en iPad</h3>
        <ol className="pub-app-pasos">
          <li>Pulsa el botón Compartir.</li>
          <li>Elige «Añadir a pantalla de inicio».</li>
        </ol>
        <p className="texto-suave">La instalación necesita que la web se abra con https.</p>
      </Modal>
    </section>
  )
}
