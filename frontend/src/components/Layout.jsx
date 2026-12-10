import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth.jsx'
import { ROLES } from '../format.js'
import { EVENTO_ABRIR_CARRITO, EVENTO_CARRITO, unidadesCarrito } from '../carrito.js'
import CarritoCajon from './CarritoCajon.jsx'
import { Boxes, Building2, ChartColumn, ClipboardList, House, Layers, LayoutDashboard, LogOut, Menu, Package, PawPrint, ReceiptText, RefreshCw, ShoppingCart, Store, Truck, UserPlus, Users, Warehouse } from 'lucide-react'
import MenuLateral, { GrupoMenu, usePantallaPequena } from './MenuLateral.jsx'
import Asistente from './Asistente.jsx'

// Preferencia de interfaz de este navegador (abierto o cerrado en escritorio); no guarda datos personales
const CLAVE_MENU = 'vetstock.menuLateral'

const PORTAL = [
  { to: '/inicio', Icono: House, texto: 'Inicio', soloClientes: true },
  { to: '/catalogo', Icono: Store, texto: 'Catálogo' },
  { to: '/mis-pedidos', Icono: ClipboardList, texto: 'Mis pedidos' },
]
const ADMINISTRACION = [
  { to: '/admin', Icono: LayoutDashboard, texto: 'Resumen' },
  { to: '/admin/productos', Icono: Boxes, texto: 'Productos' },
  { to: '/admin/stock', Icono: Warehouse, texto: 'Stock' },
  { to: '/admin/clinicas', Icono: Building2, texto: 'Clínicas' },
  { to: '/admin/solicitudes', Icono: UserPlus, texto: 'Solicitudes de alta' },
  { to: '/admin/usuarios', Icono: Users, texto: 'Usuarios' },
  { to: '/admin/pedidos', Icono: ReceiptText, texto: 'Pedidos' },
  { to: '/admin/bultos', Icono: Package, texto: 'Bultos' },
  { to: '/admin/palets', Icono: Layers, texto: 'Palets' },
  { to: '/admin/destinos', Icono: Truck, texto: 'Salidas' },
  { to: '/admin/informes', Icono: ChartColumn, texto: 'Informes' },
  { to: '/admin/odoo', Icono: RefreshCw, texto: 'Odoo' },
]

function leerPreferencia() {
  try {
    return localStorage.getItem(CLAVE_MENU) !== 'cerrado'
  } catch {
    return true
  }
}

function iniciales(nombre) {
  return String(nombre).split(/[s.]+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('')
}

function Enlaces({ lista }) {
  // end en /admin: «Resumen» solo se marca en su propia ruta y no en /admin/pedidos, etc.
  return lista.map((e) => (
    <li key={e.to}>
      <NavLink to={e.to} end={e.to === '/admin'} className={({ isActive }) => 'lateral-enlace' + (isActive ? ' activo' : '')}>
        <e.Icono size={18} aria-hidden="true" /> {e.texto}
      </NavLink>
    </li>
  ))
}

// Acceso al carrito con el número de UNIDADES totales (no de productos distintos)
function AccesoCarrito() {
  const [unidades, setUnidades] = useState(() => unidadesCarrito())
  const [abierto, setAbierto] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => {
    const abrir = () => setAbierto(true)
    window.addEventListener(EVENTO_ABRIR_CARRITO, abrir)
    return () => window.removeEventListener(EVENTO_ABRIR_CARRITO, abrir)
  }, [])
  // Al cambiar de pantalla (por ejemplo, ir a confirmar el pedido) se cierra
  useEffect(() => { setAbierto(false) }, [pathname])

  useEffect(() => {
    const refrescar = () => setUnidades(unidadesCarrito())
    refrescar()
    window.addEventListener(EVENTO_CARRITO, refrescar)
    return () => window.removeEventListener(EVENTO_CARRITO, refrescar)
  }, [])

  const etiqueta = unidades === 0 ? 'Carrito vacío' : `Carrito: ${unidades} ${unidades === 1 ? 'unidad' : 'unidades'}`
  return (
    <>
      <button type="button" className={'carrito-acceso' + (pathname === '/carrito' ? ' activo' : '')}
        aria-label={etiqueta} title={etiqueta} aria-haspopup="dialog" onClick={() => setAbierto(true)}>
        <ShoppingCart size={18} aria-hidden="true" />
        <span className="carrito-acceso-texto">Carrito</span>
        <span className="carrito-contador" data-vacio={unidades === 0} aria-hidden="true">{unidades}</span>
      </button>
      <CarritoCajon abierto={abierto} onCerrar={() => setAbierto(false)} />
    </>
  )
}

export default function Layout() {
  const { usuario, logout } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const pequena = usePantallaPequena()
  const boton = useRef(null)
  const [abiertoEscritorio, setAbiertoEscritorio] = useState(leerPreferencia)
  const [abiertoMovil, setAbiertoMovil] = useState(false)
  const abierto = pequena ? abiertoMovil : abiertoEscritorio
  const superpuesto = pequena

  // En pantalla pequeña el panel se cierra al elegir una ruta
  useEffect(() => { setAbiertoMovil(false) }, [pathname])

  function alternar() {
    if (pequena) {
      setAbiertoMovil((v) => !v)
      return
    }
    setAbiertoEscritorio((v) => {
      try { localStorage.setItem(CLAVE_MENU, v ? 'cerrado' : 'abierto') } catch { /* sin preferencia guardada */ }
      return !v
    })
  }

  async function salir() {
    await logout()
    navigate('/login')
  }

  const esAdmin = usuario?.rol === 'ADMIN'
  const portal = PORTAL.filter((e) => !(esAdmin && e.soloClientes))

  return (
    <div className="layout">
      {/* WCAG 2.4.1: con el teclado, saltar la cabecera y el menú lateral */}
      <a className="saltar-contenido" href="#contenido">Saltar al contenido</a>
      <header className="cabecera">
        <div className="cabecera-interior">
          {usuario && (
            <button ref={boton} type="button" className="menu-boton" aria-expanded={abierto} aria-controls="menu-lateral" onClick={alternar}>
              <Menu size={20} aria-hidden="true" /> <span className="solo-lector">Menú</span>
            </button>
          )}
          <NavLink to="/portal" className="marca">
            <span className="marca-sello" aria-hidden="true"><PawPrint size={17} strokeWidth={2.4} /></span> VetStock <span className="marca-suave">Manager</span>
          </NavLink>

          <div className="cabecera-derecha">
            {usuario && (
              <>
                <span className="usuario-info">
                  <span className="usuario-textos">
                    <strong>{usuario.nombreCompleto || usuario.username}</strong>
                    <small>{ROLES[usuario.rol] || usuario.rol}{usuario.clinicaNombre ? `, ${usuario.clinicaNombre}` : ''}</small>
                  </span>
                  <span className="avatar" aria-hidden="true">{iniciales(usuario.nombreCompleto || usuario.username)}</span>
                </span>
                <Asistente />
                <AccesoCarrito />
                <button type="button" className="btn btn-fantasma" onClick={salir} aria-label="Salir"><LogOut size={17} aria-hidden="true" /> <span className="boton-salir-texto">Salir</span></button>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="marco">
        {usuario && (
          <MenuLateral id="menu-lateral" etiqueta="Navegación principal" abierto={abierto} superpuesto={superpuesto}
            onCerrar={() => setAbiertoMovil(false)} botonRef={boton}>
            {esAdmin ? (
              <>
                <GrupoMenu id="grupo-portal" titulo="Portal del cliente" contieneActiva={portal.some((e) => pathname === e.to)}>
                  <Enlaces lista={portal} />
                </GrupoMenu>
                <GrupoMenu id="grupo-admin" titulo="Administración" contieneActiva={pathname.startsWith('/admin')}>
                  <Enlaces lista={ADMINISTRACION} />
                </GrupoMenu>
              </>
            ) : (
              <>
                <p className="lateral-titulo">Portal del cliente</p>
                <ul className="lateral-lista"><Enlaces lista={portal} /></ul>
              </>
            )}
          </MenuLateral>
        )}

        {/* Con el panel superpuesto abierto, lo de detrás no recibe foco ni clics */}
        <div className="marco-contenido" inert={abierto && superpuesto ? '' : undefined}>
          <main className="contenido" id="contenido" tabIndex={-1}>
            {usuario?.clinicaActiva === false && (
              <p className="caja-aviso aviso-clinica" role="status">
                <strong>{usuario.clinicaNombre} está desactivada.</strong> Puedes consultar tus pedidos, pero no crear
                pedidos nuevos ni enviarlos a firma. Si crees que es un error, contacta con la distribuidora.
              </p>
            )}
            <Outlet />
          </main>
          <footer className="pie">
            © {new Date().getFullYear()} VetStock Manager
          </footer>
        </div>
      </div>
    </div>
  )
}
