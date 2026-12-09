import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { CircleCheck, CircleOff, Minus, Plus, Search, ShoppingCart, TriangleAlert, X } from 'lucide-react'
import { api } from '../api.js'
import { dinero } from '../format.js'
import { abrirCarrito, anadirAlCarrito } from '../carrito.js'
import { useNotificaciones } from '../components/Notificaciones.jsx'
import { ErrorBox, SinDatos } from '../components/Spinner.jsx'
import { EsqueletoTarjetas } from '../components/ui/Esqueleto.jsx'

const DISPONIBILIDAD = [
  { valor: '', texto: 'Todos' },
  { valor: 'con-stock', texto: 'Con stock' },
  { valor: 'pocas', texto: 'Pocas unidades' },
]

const ORDEN = {
  nombre: { texto: 'Nombre (A-Z)', fn: (a, b) => a.nombre.localeCompare(b.nombre, 'es') },
  'precio-asc': { texto: 'Precio: de menor a mayor', fn: (a, b) => Number(a.precio) - Number(b.precio) },
  'precio-desc': { texto: 'Precio: de mayor a menor', fn: (a, b) => Number(b.precio) - Number(a.precio) },
  stock: { texto: 'Más stock disponible', fn: (a, b) => Number(b.stockDisponible) - Number(a.stockDisponible) },
}

/** Quita tildes y mayúsculas para que «hipoalergenico» encuentre «Hipoalergénico». */
function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function disponibilidad(p) {
  if (p.activo === false) return { clave: 'retirado', texto: 'No disponible', clase: 'est-cancelado', Icono: CircleOff }
  const stock = Number(p.stockDisponible)
  if (!(stock > 0)) return { clave: 'sin-stock', texto: 'Sin stock', clase: 'est-neutro', Icono: CircleOff }
  if (p.stockMinimo != null && stock <= Number(p.stockMinimo)) {
    return { clave: 'pocas', texto: `Quedan ${stock}`, clase: 'est-pago-pendiente', Icono: TriangleAlert }
  }
  return { clave: 'con-stock', texto: `${stock} disponibles`, clase: 'est-firmado', Icono: CircleCheck }
}

export default function Catalogo() {
  const [productos, setProductos] = useState(null)
  const [error, setError] = useState(null)

  const [busqueda, setBusqueda] = useState('')
  const busquedaDiferida = useDeferredValue(busqueda)
  const [categoria, setCategoria] = useState('')
  const [estadoStock, setEstadoStock] = useState('')
  const [orden, setOrden] = useState('nombre')
  const [cantidades, setCantidades] = useState({}) // unidades elegidas en cada tarjeta
  const { notificar } = useNotificaciones()

  // El catálogo se carga una vez y se filtra en el navegador: la búsqueda responde al instante
  async function cargar() {
    setError(null)
    setProductos(null)
    try {
      const datos = await api.get('/api/productos')
      setProductos(Array.isArray(datos) ? datos : [])
    } catch (err) {
      setError(err.message)
    }
  }

  useEffect(() => { cargar() }, [])

  const categorias = useMemo(() => {
    const cuenta = new Map()
    for (const p of productos || []) if (p.categoria) cuenta.set(p.categoria, (cuenta.get(p.categoria) || 0) + 1)
    return [...cuenta.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'))
  }, [productos])

  const visibles = useMemo(() => {
    const palabras = normalizar(busquedaDiferida).split(/\s+/).filter(Boolean)
    return (productos || [])
      .filter((p) => !categoria || p.categoria === categoria)
      .filter((p) => {
        if (!estadoStock) return true
        const d = disponibilidad(p).clave
        return estadoStock === 'con-stock' ? d === 'con-stock' || d === 'pocas' : d === estadoStock
      })
      .filter((p) => {
        if (palabras.length === 0) return true
        const texto = normalizar(`${p.nombre} ${p.codigo} ${p.descripcion || ''} ${p.categoria || ''}`)
        return palabras.every((palabra) => texto.includes(palabra))
      })
      .sort(ORDEN[orden].fn)
  }, [productos, busquedaDiferida, categoria, estadoStock, orden])

  const hayFiltros = busqueda || categoria || estadoStock

  function limpiarFiltros() {
    setBusqueda('')
    setCategoria('')
    setEstadoStock('')
  }

  function fijarCantidad(p, valor) {
    const maximo = Math.max(1, Number(p.stockDisponible) || 1)
    const n = Math.min(maximo, Math.max(1, Math.floor(Number(valor) || 1)))
    setCantidades((actual) => ({ ...actual, [p.id]: n }))
  }

  function agregar(p) {
    const cantidad = Number(cantidades[p.id] ?? 1)
    const resultado = anadirAlCarrito(p, cantidad)
    if (!resultado.ok) {
      notificar({ tipo: 'error', texto: resultado.mensaje, enlace: { texto: 'Ver carrito', accion: abrirCarrito } })
      return
    }
    notificar({
      texto: `${cantidad === 1 ? 'Se ha añadido 1 unidad' : `Se han añadido ${cantidad} unidades`} de «${p.nombre}».`,
      enlace: { texto: 'Ver carrito', accion: abrirCarrito },
    })
    setCantidades((actual) => ({ ...actual, [p.id]: 1 }))
  }

  return (
    <section>
      <div className="pagina-cabecera">
        <div>
          <h1>Catálogo</h1>
          <p className="texto-suave">Precios sin IVA. En los pedidos nuevos se aplica el IVA del 4 % configurado para esta prueba.</p>
        </div>
      </div>

      <div className="catalogo-filtros">
        <label className="input-con-icono catalogo-busqueda">
          <Search aria-hidden="true" />
          <span className="solo-lector">Buscar productos</span>
          <input className="input" type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Busca por nombre, código o descripción" autoComplete="off" />
        </label>
        <label className="catalogo-orden">
          <span className="solo-lector">Ordenar</span>
          <select className="input" value={orden} onChange={(e) => setOrden(e.target.value)}>
            {Object.entries(ORDEN).map(([clave, o]) => <option key={clave} value={clave}>{o.texto}</option>)}
          </select>
        </label>
      </div>

      <div className="catalogo-chips">
        <div className="vistas-pedidos" role="group" aria-label="Categoría">
          <button type="button" className="btn btn-mini" aria-pressed={!categoria} onClick={() => setCategoria('')}>Todas</button>
          {categorias.map(([c, n]) => (
            <button key={c} type="button" className="btn btn-mini" aria-pressed={categoria === c}
              onClick={() => setCategoria(categoria === c ? '' : c)}>
              {c} <span className="catalogo-cuenta">{n}</span>
            </button>
          ))}
        </div>
        <div className="vistas-pedidos" role="group" aria-label="Disponibilidad">
          {DISPONIBILIDAD.map((d) => (
            <button key={d.valor} type="button" className="btn btn-mini" aria-pressed={estadoStock === d.valor}
              onClick={() => setEstadoStock(d.valor)}>{d.texto}</button>
          ))}
        </div>
      </div>

      <ErrorBox mensaje={error} onReintentar={cargar} />
      {!productos && !error && <EsqueletoTarjetas cantidad={8} />}

      {productos && (
        <p className="catalogo-resumen" aria-live="polite">
          {visibles.length === productos.length
            ? `${productos.length} productos`
            : `${visibles.length} de ${productos.length} productos`}
          {hayFiltros && (
            <button type="button" className="btn btn-fantasma btn-mini" onClick={limpiarFiltros}>
              <X size={14} aria-hidden="true" /> Quitar filtros
            </button>
          )}
        </p>
      )}

      {productos && visibles.length === 0 && (
        <SinDatos mensaje="Ningún producto coincide con la búsqueda.">
          {hayFiltros && <button type="button" className="btn btn-secundario" onClick={limpiarFiltros}>Quitar filtros</button>}
        </SinDatos>
      )}

      {visibles.length > 0 && (
        <div className="rejilla-productos">
          {visibles.map((p) => {
            const d = disponibilidad(p)
            const sePuede = d.clave === 'con-stock' || d.clave === 'pocas'
            const cantidad = cantidades[p.id] ?? 1
            return (
              <article key={p.id} className={'tarjeta producto' + (sePuede ? '' : ' producto-inactivo')}>
                <div className="producto-cabecera">
                  <span className="producto-codigo">{p.codigo}</span>
                  <span className={`etiqueta ${d.clase}`}><d.Icono aria-hidden="true" strokeWidth={2.2} /> {d.texto}</span>
                </div>
                <h2 className="producto-nombre">{p.nombre}</h2>
                {p.descripcion && <p className="producto-descripcion">{p.descripcion}</p>}
                {p.categoria && <p className="producto-meta"><span className="chip">{p.categoria}</span></p>}
                <div className="producto-pie">
                  <span className="producto-precio">{dinero(p.precio)} <small>sin IVA</small></span>
                </div>
                {sePuede ? (
                  <div className="producto-anadir">
                    <div className="paso-cantidad" role="group" aria-label={`Unidades de ${p.nombre}`}>
                      <button type="button" aria-label="Una unidad menos" disabled={cantidad <= 1}
                        onClick={() => fijarCantidad(p, cantidad - 1)}><Minus size={15} aria-hidden="true" /></button>
                      <input type="number" inputMode="numeric" min="1" max={p.stockDisponible} value={cantidad}
                        onChange={(e) => setCantidades((actual) => ({ ...actual, [p.id]: e.target.value }))}
                        onBlur={(e) => fijarCantidad(p, e.target.value)} aria-label={`Unidades de ${p.nombre}`} />
                      <button type="button" aria-label="Una unidad más" disabled={cantidad >= Number(p.stockDisponible)}
                        onClick={() => fijarCantidad(p, Number(cantidad) + 1)}><Plus size={15} aria-hidden="true" /></button>
                    </div>
                    <button type="button" className="btn btn-primario" onClick={() => agregar(p)}>
                      <ShoppingCart size={16} aria-hidden="true" /> Añadir
                    </button>
                  </div>
                ) : (
                  <p className="texto-suave producto-no-disponible">{d.clave === 'retirado' ? 'Retirado del catálogo' : 'Sin stock por ahora'}</p>
                )}
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
