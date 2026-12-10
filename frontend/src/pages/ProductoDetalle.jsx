import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Minus, Plus, ShoppingCart } from 'lucide-react'
import { api } from '../api.js'
import { dinero, estimarImportesPedido } from '../format.js'
import { abrirCarrito, anadirAlCarrito, leerCarrito, EVENTO_CARRITO } from '../carrito.js'
import { useNotificaciones } from '../components/Notificaciones.jsx'
import { ErrorBox, Spinner } from '../components/Spinner.jsx'
import { disponibilidad, sePuedePedir } from '../components/catalogo/disponibilidad.js'
import FotoProducto from '../components/catalogo/FotoProducto.jsx'

/**
 * Ficha de un producto del catálogo: datos completos, precio con IVA estimado, añadir al carrito
 * y otros productos de la misma categoría. Los precios definitivos los calcula siempre el servidor.
 */
export default function ProductoDetalle() {
  const { id } = useParams()
  const [producto, setProducto] = useState(null)
  const [catalogo, setCatalogo] = useState([])
  const [error, setError] = useState(null)
  const [cantidad, setCantidad] = useState(1)
  const [enCarrito, setEnCarrito] = useState(0)
  const { notificar } = useNotificaciones()

  async function cargar() {
    setError(null)
    setProducto(null)
    try {
      const [p, todos] = await Promise.all([api.get(`/api/productos/${id}`), api.get('/api/productos')])
      setProducto(p)
      setCatalogo(Array.isArray(todos) ? todos : [])
      setCantidad(1)
    } catch (err) {
      // Un producto que no existe no se arregla reintentando: solo se ofrece volver al catálogo
      setError({ mensaje: err.message, reintentable: err.status !== 404 })
    }
  }

  useEffect(() => { cargar() }, [id])

  // Unidades de este producto que ya están en el carrito (se actualiza si cambia desde el cajón)
  useEffect(() => {
    const contar = () => setEnCarrito(leerCarrito().find((l) => String(l.productoId) === String(id))?.cantidad || 0)
    contar()
    window.addEventListener(EVENTO_CARRITO, contar)
    return () => window.removeEventListener(EVENTO_CARRITO, contar)
  }, [id])

  const relacionados = useMemo(() => {
    if (!producto?.categoria) return []
    return catalogo
      .filter((p) => p.id !== producto.id && p.categoria === producto.categoria && p.activo !== false)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .slice(0, 4)
  }, [catalogo, producto])

  if (error) {
    return (
      <section>
        <Link to="/catalogo" className="enlace-volver"><ArrowLeft size={15} aria-hidden="true" /> Volver al catálogo</Link>
        <ErrorBox mensaje={error.mensaje} onReintentar={error.reintentable ? cargar : undefined} />
      </section>
    )
  }
  if (!producto) return <Spinner texto="Cargando el producto…" />

  const d = disponibilidad(producto)
  const disponible = sePuedePedir(producto)
  const maximo = Math.max(1, Number(producto.stockDisponible) || 1)
  const fijar = (valor) => setCantidad(Math.min(maximo, Math.max(1, Math.floor(Number(valor) || 1))))
  const importes = estimarImportesPedido([{ precio: producto.precio, cantidad: Number(cantidad) || 1 }])

  function agregar() {
    const n = Number(cantidad) || 1
    const resultado = anadirAlCarrito(producto, n)
    if (!resultado.ok) {
      notificar({ tipo: 'error', texto: resultado.mensaje, enlace: { texto: 'Ver carrito', accion: abrirCarrito } })
      return
    }
    notificar({
      texto: `${n === 1 ? 'Se ha añadido 1 unidad' : `Se han añadido ${n} unidades`} de «${producto.nombre}».`,
      enlace: { texto: 'Ver carrito', accion: abrirCarrito },
    })
    setCantidad(1)
  }

  return (
    <section className="ficha-producto">
      <Link to="/catalogo" className="enlace-volver"><ArrowLeft size={15} aria-hidden="true" /> Volver al catálogo</Link>

      <div className="tarjeta ficha-producto-principal">
        <div className="ficha-producto-datos">
          <FotoProducto codigo={producto.codigo} className="foto-producto-grande" />
          <div className="producto-cabecera">
            <span className="producto-codigo">Código {producto.codigo}</span>
            <span className={`etiqueta ${d.clase}`}><d.Icono aria-hidden="true" strokeWidth={2.2} /> {d.texto}</span>
          </div>
          <h1 className="ficha-producto-nombre">{producto.nombre}</h1>
          {producto.categoria && <p className="producto-meta"><span className="chip">{producto.categoria}</span></p>}
          <p className="ficha-producto-descripcion">{producto.descripcion || 'Este producto no tiene descripción.'}</p>
        </div>

        <aside className="ficha-producto-compra" aria-label="Precio y pedido">
          <p className="ficha-producto-precio">{dinero(producto.precio)} <small>por unidad, sin IVA</small></p>
          <dl className="ficha-producto-importes">
            <div><dt>{Number(cantidad) || 1} {Number(cantidad) === 1 ? 'unidad' : 'unidades'}</dt><dd>{dinero(importes.baseImponible)}</dd></div>
            <div><dt>IVA estimado ({importes.ivaPorcentaje} %)</dt><dd>{dinero(importes.importeIva)}</dd></div>
            <div className="ficha-producto-total"><dt>Total estimado</dt><dd>{dinero(importes.total)}</dd></div>
          </dl>
          {disponible ? (
            <>
              <div className="producto-anadir">
                <div className="paso-cantidad" role="group" aria-label={`Unidades de ${producto.nombre}`}>
                  <button type="button" aria-label="Una unidad menos" disabled={cantidad <= 1} onClick={() => fijar(cantidad - 1)}>
                    <Minus size={15} aria-hidden="true" />
                  </button>
                  <input type="number" inputMode="numeric" min="1" max={maximo} value={cantidad}
                    onChange={(e) => setCantidad(e.target.value)} onBlur={(e) => fijar(e.target.value)}
                    aria-label={`Unidades de ${producto.nombre}`} />
                  <button type="button" aria-label="Una unidad más" disabled={cantidad >= maximo} onClick={() => fijar(Number(cantidad) + 1)}>
                    <Plus size={15} aria-hidden="true" />
                  </button>
                </div>
                <button type="button" className="btn btn-primario" onClick={agregar}>
                  <ShoppingCart size={16} aria-hidden="true" /> Añadir al carrito
                </button>
              </div>
              {enCarrito > 0 && (
                <p className="texto-suave ficha-producto-en-carrito">
                  Ya tienes {enCarrito} {enCarrito === 1 ? 'unidad' : 'unidades'} en el carrito.{' '}
                  <button type="button" className="enlace-boton" onClick={abrirCarrito}>Ver carrito</button>
                </p>
              )}
            </>
          ) : (
            <p className="texto-suave producto-no-disponible">{d.clave === 'retirado' ? 'Retirado del catálogo' : 'Sin stock por ahora'}</p>
          )}
          <p className="texto-suave ficha-producto-nota">El importe definitivo lo calcula el servidor al crear el pedido.</p>
        </aside>
      </div>

      {relacionados.length > 0 && (
        <div className="ficha-producto-relacionados">
          <h2>Otros productos de {producto.categoria}</h2>
          <ul>
            {relacionados.map((p) => {
              const dr = disponibilidad(p)
              return (
                <li key={p.id}>
                  <Link to={`/catalogo/${p.id}`} className="tarjeta ficha-producto-relacionado">
                    <FotoProducto codigo={p.codigo} />
                    <strong>{p.nombre}</strong>
                    <span>{dinero(p.precio)} <small>sin IVA</small></span>
                    <span className={`etiqueta ${dr.clase}`}>{dr.texto}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </section>
  )
}
