import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Building2, Check, ClipboardCheck, CreditCard, FileSignature, KeyRound, LockKeyhole, Menu, Package,
  PawPrint, PenLine, RefreshCw, ScanSearch, ShieldCheck, Smartphone, Truck, UserCheck, Warehouse,
} from 'lucide-react'
import { useAuth } from '../../auth.jsx'
import MenuLateral from '../../components/MenuLateral.jsx'
import { DESARROLLADOR, TECNOLOGIAS, emailValido, urlValida } from './datosDesarrollador.js'
import FormularioSolicitud from './FormularioSolicitud.jsx'
import SeccionApp from './SeccionApp.jsx'
import '../../publico.css'

// Recorrido real de un pedido. Firma y pago pueden llegar en cualquier orden.
const RECORRIDO = [
  { Icono: ClipboardCheck, titulo: 'La clínica pide', texto: 'Elige del catálogo con el stock a la vista. Al enviarlo, las unidades quedan reservadas 72 horas.' },
  { Icono: FileSignature, titulo: 'El veterinario firma', texto: 'Su veterinario asignado revisa líneas y total y firma. Si el pedido cambia, la firma deja de valer.' },
  { Icono: CreditCard, titulo: 'La clínica paga', texto: 'Antes o después de la firma. El pago cuenta cuando llega la confirmación firmada del proveedor.' },
  { Icono: Package, titulo: 'El almacén prepara', texto: 'Solo con firma válida y pago completo. Los bultos salen del peso: uno por cada 25 kg.' },
  { Icono: Truck, titulo: 'Sale en su ruta', texto: 'Los bultos van al palet de la salida de la clínica y el stock se descuenta al expedir.' },
]

// Lo que cada perfil puede hacer hoy en la aplicación
const PERFILES = [
  {
    Icono: Building2, titulo: 'Clínicas',
    puntos: ['Catálogo con búsqueda y stock disponible', 'Carrito por usuario y pedidos repetibles', 'Estado de firma, pago y envío de cada pedido', 'Documentos PDF del pedido'],
  },
  {
    Icono: UserCheck, titulo: 'Veterinarios',
    puntos: ['Lista de pedidos pendientes de su firma', 'Revisión del contenido antes de firmar', 'Firma con el ratón o con el dedo', 'Rechazo con motivo'],
  },
  {
    Icono: Warehouse, titulo: 'Distribuidora',
    puntos: ['Pedidos por firma, pago y salida', 'Preparación, bultos, palets y expedición', 'Productos, stock, clínicas y usuarios', 'Sincronización con Odoo 18'],
  },
]

// Reglas que la aplicación hace cumplir en el servidor (no son promesas comerciales)
const GARANTIAS = [
  { Icono: ShieldCheck, titulo: 'Nada se prepara a medias', texto: 'El almacén no puede empezar un pedido sin la firma válida del veterinario asignado y el pago completo.' },
  { Icono: LockKeyhole, titulo: 'Cada clínica ve lo suyo', texto: 'Los permisos se comprueban en el servidor: un pedido de otra clínica no se abre aunque se escriba su dirección.' },
  { Icono: KeyRound, titulo: 'Importes que no se tocan', texto: 'Precios, IVA y totales los calcula el servidor. Lo que envía el navegador se ignora.' },
  { Icono: ScanSearch, titulo: 'Altas revisadas', texto: 'Cada clínica nueva adjunta un documento que una persona comprueba antes de aprobar el acceso.' },
]

const PASOS_ALTA = [
  ['Solicitud', 'Datos de la clínica, del veterinario responsable y un documento acreditativo.'],
  ['Revisión', 'Una persona comprueba el documento y los datos.'],
  ['Activación', 'El veterinario responsable elige su contraseña con un enlace de un solo uso.'],
]

const SECCIONES = [
  ['recorrido', 'Cómo funciona'],
  ['perfiles', 'Para quién'],
  ['garantias', 'Reglas'],
  ['app', 'App'],
  ['solicitud', 'Solicitar alta'],
  ['desarrollador', 'Proyecto'],
]

function EnlacesDesarrollador() {
  const { email, github, linkedin } = DESARROLLADOR
  const enlaces = [
    emailValido(email) && { texto: 'Correo', href: `mailto:${email}` },
    urlValida(github) && { texto: 'GitHub', href: github },
    urlValida(linkedin) && { texto: 'LinkedIn', href: linkedin },
  ].filter(Boolean)
  if (enlaces.length === 0) return null
  return (
    <p className="pub-enlaces">
      {enlaces.map((e) => (
        <a key={e.texto} className="btn btn-secundario" href={e.href} target="_blank" rel="noreferrer">{e.texto}</a>
      ))}
    </p>
  )
}

/**
 * Ilustración del hero: un pedido de ejemplo con sus dos condiciones
 * (firma y pago) que se unen en «Listo para preparar». Es decorativa; el texto lo explica también.
 */
function PedidoEjemplo() {
  return (
    <figure className="pub-pedido" aria-labelledby="pub-pedido-pie">
      <div className="pub-pedido-cabecera">
        <div>
          <span className="pub-pedido-numero">Pedido VSM-27</span>
          <span className="pub-pedido-clinica">Clínica Veterinaria San Roque</span>
        </div>
        <span className="etiqueta est-listo"><Check aria-hidden="true" strokeWidth={2.6} /> Listo para preparar</span>
      </div>
      <ul className="pub-pedido-lineas" aria-hidden="true">
        <li><span>Pienso hipoalergénico 12 kg</span><span>3 ud.</span></li>
        <li><span>Guantes de nitrilo, caja de 100</span><span>1 ud.</span></li>
      </ul>
      <div className="pub-pedido-vias" aria-hidden="true">
        <div className="pub-via">
          <PenLine size={16} />
          <div><strong>Firma</strong><span>Dr. Antonio García</span></div>
          <Check size={16} className="pub-via-ok" strokeWidth={3} />
        </div>
        <div className="pub-via">
          <CreditCard size={16} />
          <div><strong>Pago</strong><span>Confirmado por el proveedor</span></div>
          <Check size={16} className="pub-via-ok" strokeWidth={3} />
        </div>
        <div className="pub-via-union" />
      </div>
      <div className="pub-pedido-logistica" aria-hidden="true">
        <span><Package size={15} /> 38,1 kg en 2 bultos</span>
        <span><Truck size={15} /> Salida 14, Regional</span>
      </div>
      <figcaption id="pub-pedido-pie">Ejemplo de pedido.</figcaption>
    </figure>
  )
}

export default function Presentacion() {
  const { usuario } = useAuth()
  const portal = usuario ? { texto: 'Ir al portal', a: '/portal' } : { texto: 'Acceder', a: '/login' }
  const [menuAbierto, setMenuAbierto] = useState(false)
  const boton = useRef(null)

  return (
    <div className="publico">
      <a className="pub-saltar" href="#contenido">Saltar al contenido</a>
      <header className="pub-cabecera">
        <div className="pub-ancho pub-cabecera-interior">
          <button ref={boton} type="button" className="pub-menu-boton" aria-expanded={menuAbierto} aria-controls="menu-publico"
            onClick={() => setMenuAbierto((v) => !v)}>
            <Menu size={20} aria-hidden="true" /> <span className="solo-lector">Menú</span>
          </button>
          <Link to="/" className="pub-marca">
            <span className="marca-sello" aria-hidden="true"><PawPrint size={17} strokeWidth={2.4} /></span> VetStock Manager
          </Link>
          <nav className="pub-nav" aria-label="Secciones">
            {SECCIONES.slice(0, 3).map(([ancla, texto]) => <a key={ancla} href={`#${ancla}`}>{texto}</a>)}
          </nav>
          <a className="btn btn-secundario pub-solo-ancho" href="#solicitud">Solicitar alta</a>
          <Link className="btn btn-oscuro pub-acceso" to={portal.a}>{portal.texto}</Link>
        </div>
      </header>

      {/* En la web pública el menú siempre se abre como panel superpuesto */}
      <MenuLateral id="menu-publico" etiqueta="Menú de la web" abierto={menuAbierto} superpuesto
        onCerrar={() => setMenuAbierto(false)} botonRef={boton}>
        <p className="lateral-titulo">En esta página</p>
        <ul className="lateral-lista">
          {SECCIONES.map(([ancla, texto]) => (
            <li key={ancla}><a className="lateral-enlace" href={`#${ancla}`} onClick={() => setMenuAbierto(false)}>{texto}</a></li>
          ))}
        </ul>
        <p className="lateral-titulo">Portal</p>
        <ul className="lateral-lista">
          <li><Link className="lateral-enlace" to={portal.a}>{portal.texto === 'Acceder' ? 'Acceder al portal' : portal.texto}</Link></li>
        </ul>
      </MenuLateral>

      <main id="contenido">
        <section className="pub-hero">
          <div className="pub-ancho pub-hero-rejilla">
            <div className="pub-hero-texto">
              <p className="pub-eslogan">Tu almacén veterinario, a un clic.</p>
              <h1>Los pedidos de tu clínica veterinaria, sin papeleo y con la firma del veterinario.</h1>
              <p className="pub-entrada">
                VetStock Manager une a clínicas, veterinarios y distribuidora en un mismo recorrido: catálogo con stock real,
                firma del veterinario responsable, pago confirmado y preparación por bultos y rutas de salida.
              </p>
              <p className="pub-acciones">
                <a className="btn btn-primario btn-grande" href="#solicitud">Solicitar alta de clínica</a>
                <Link className="btn btn-secundario btn-grande" to={portal.a}>{portal.texto === 'Acceder' ? 'Ya tengo cuenta' : portal.texto}</Link>
              </p>
            </div>
            <PedidoEjemplo />
          </div>
          <div className="pub-ancho">
            <dl className="pub-datos">
              <div><dt>Reserva de stock</dt><dd>72 h mientras falta el pago</dd></div>
              <div><dt>Bultos</dt><dd>Hasta 25 kg cada uno</dd></div>
              <div><dt>Odoo 18</dt><dd>Pedidos y altas sincronizados</dd></div>
              <div><dt>App Android</dt><dd>Para clínicas y veterinarios</dd></div>
            </dl>
          </div>
        </section>

        <section className="pub-seccion pub-equipo" aria-labelledby="pub-equipo-titulo">
          <div className="pub-ancho pub-equipo-rejilla">
            <figure className="pub-equipo-foto">
              <img
                src="/images/hero-vetstock.webp"
                alt="Una veterinaria con bata y fonendoscopio da la mano a un comercial de VetStock que lleva una tableta, en una clínica con cajas de un pedido sobre el mostrador."
                width="1672" height="941" loading="lazy" decoding="async"
              />
            </figure>
            <div className="pub-equipo-texto">
              <h2 id="pub-equipo-titulo">La distribuidora, al lado de la clínica</h2>
              <p>
                El equipo de la clínica pide cuando lo necesita y el veterinario responsable autoriza cada pedido.
                La distribuidora ve el mismo pedido, con su firma y su pago, y lo prepara sin llamadas ni hojas sueltas.
              </p>
              <ul>
                <li><Check size={15} aria-hidden="true" strokeWidth={2.6} /> Un único pedido para la clínica, el veterinario y el almacén</li>
                <li><Check size={15} aria-hidden="true" strokeWidth={2.6} /> Factura y hoja de pedido en PDF al quedar pagado y firmado</li>
                <li><Check size={15} aria-hidden="true" strokeWidth={2.6} /> Pedidos y altas sincronizados con Odoo</li>
              </ul>
            </div>
          </div>
        </section>

        <section id="recorrido" className="pub-seccion">
          <div className="pub-ancho">
            <h2>Cómo viaja un pedido</h2>
            <p className="pub-intro">Cinco pasos, cada uno con su responsable. La aplicación no deja saltarse ninguno.</p>
            <ol className="pub-recorrido">
              {RECORRIDO.map(({ Icono, titulo, texto }) => (
                <li key={titulo}>
                  <span className="pub-recorrido-icono" aria-hidden="true"><Icono size={20} /></span>
                  <h3>{titulo}</h3>
                  <p>{texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="perfiles" className="pub-seccion pub-seccion-alterna">
          <div className="pub-ancho">
            <h2>Una herramienta, tres puestos de trabajo</h2>
            <div className="pub-perfiles">
              {PERFILES.map(({ Icono, titulo, puntos }) => (
                <article key={titulo} className="pub-perfil">
                  <h3><Icono size={20} aria-hidden="true" /> {titulo}</h3>
                  <ul>{puntos.map((p) => <li key={p}><Check size={15} aria-hidden="true" strokeWidth={2.6} /> {p}</li>)}</ul>
                </article>
              ))}
            </div>
            <p className="pub-nota"><Smartphone size={16} aria-hidden="true" /> Las clínicas y los veterinarios también pueden pedir y firmar desde la app Android.</p>
          </div>
        </section>

        <SeccionApp />

        <section id="garantias" className="pub-seccion pub-seccion-oscura">
          <div className="pub-ancho">
            <h2>Reglas que no dependen de la buena memoria</h2>
            <ul className="pub-garantias">
              {GARANTIAS.map(({ Icono, titulo, texto }) => (
                <li key={titulo}>
                  <Icono size={22} aria-hidden="true" />
                  <h3>{titulo}</h3>
                  <p>{texto}</p>
                </li>
              ))}
            </ul>
            <p className="pub-nota pub-nota-clara"><RefreshCw size={16} aria-hidden="true" /> Si Odoo no responde, el cambio queda guardado en VetStock y se reintenta sin duplicar pedidos.</p>
          </div>
        </section>

        <section id="solicitud" className="pub-seccion pub-seccion-alterna">
          <div className="pub-ancho pub-alta">
            <div className="pub-alta-intro">
              <h2>Da de alta tu clínica</h2>
              <p>Envía los datos de la clínica y de su veterinario responsable. Nadie obtiene acceso hasta que una persona lo revisa.</p>
              <ol className="pub-alta-pasos">
                {PASOS_ALTA.map(([titulo, texto]) => <li key={titulo}><strong>{titulo}</strong><span>{texto}</span></li>)}
              </ol>
            </div>
            <div className="pub-alta-formulario">
              <FormularioSolicitud />
            </div>
          </div>
        </section>

        <section id="desarrollador" className="pub-seccion">
          <div className="pub-ancho pub-desarrollador">
            {DESARROLLADOR.foto ? (
              <img className="pub-foto" src={DESARROLLADOR.foto} alt={`Fotografía de ${DESARROLLADOR.nombre}`} width="160" height="160" />
            ) : (
              <div className="pub-foto pub-foto-vacia" role="img" aria-label="Espacio reservado para la fotografía"><PawPrint size={40} aria-hidden="true" /></div>
            )}
            <div>
              <h2>Sobre el proyecto</h2>
              <p className="pub-nombre">{DESARROLLADOR.nombre}</p>
              <p>{DESARROLLADOR.descripcion}</p>
              <ul className="pub-tecnologias" aria-label="Tecnologías del proyecto">
                {TECNOLOGIAS.map((t) => <li key={t}>{t}</li>)}
              </ul>
              <EnlacesDesarrollador />
            </div>
          </div>
        </section>
      </main>

      <footer className="pub-pie">
        <div className="pub-ancho">
          <p><strong>VetStock Manager</strong>. <Link to={portal.a}>Acceso al portal</Link></p>
          <h2 id="privacidad" className="pub-pie-titulo">Privacidad del formulario</h2>
          <p>Los datos del formulario se usan para revisar la solicitud y, si se aprueba, dar de alta la clínica y su veterinario
            responsable. Los consulta el personal autorizado de la distribuidora en VetStock Manager y en Odoo. No se usan con fines publicitarios.</p>
          <p>La imagen que se adjunta solo sirve para que una persona compruebe la relación del veterinario responsable con la clínica.
            No se publica, no se analiza de forma automática y solo la ve el personal autorizado.</p>
        </div>
      </footer>
    </div>
  )
}
