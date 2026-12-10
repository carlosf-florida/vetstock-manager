import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Minus, Plus, ShoppingCart, Trash2 } from 'lucide-react'
import { Cajon } from './ui/Superpuesto.jsx'
import FotoProducto from './catalogo/FotoProducto.jsx'
import { dinero, estimarImportesPedido } from '../format.js'
import {
  EVENTO_CARRITO, cambiarCantidad, leerCarrito, maximoPermitido, quitarDelCarrito, unidadesCarrito,
} from '../carrito.js'

/**
 * Carrito lateral: se abre desde la cabecera en cualquier pantalla para revisar y
 * ajustar cantidades sin perder la búsqueda del catálogo. El pedido se confirma en
 * /carrito, donde se comprueba el stock actual y se eligen observaciones.
 */
export default function CarritoCajon({ abierto, onCerrar }) {
  const [lineas, setLineas] = useState(leerCarrito)

  useEffect(() => {
    const refrescar = () => setLineas(leerCarrito())
    refrescar()
    window.addEventListener(EVENTO_CARRITO, refrescar)
    return () => window.removeEventListener(EVENTO_CARRITO, refrescar)
  }, [abierto])

  const unidades = unidadesCarrito(lineas)
  const importes = estimarImportesPedido(lineas)
  const titulo = unidades === 0 ? 'Carrito' : `Carrito (${unidades} ${unidades === 1 ? 'unidad' : 'unidades'})`

  return (
    <Cajon
      abierto={abierto}
      titulo={titulo}
      onCerrar={onCerrar}
      pie={lineas.length > 0 && (
        <>
          <dl className="cajon-totales">
            <div><dt>Base imponible</dt><dd>{dinero(importes.baseImponible)}</dd></div>
            <div><dt>IVA estimado ({importes.ivaPorcentaje} %)</dt><dd>{dinero(importes.importeIva)}</dd></div>
            <div className="cajon-total"><dt>Total estimado</dt><dd>{dinero(importes.total)}</dd></div>
          </dl>
          <p className="texto-suave cajon-nota">El importe definitivo lo calcula el servidor al crear el pedido.</p>
          <Link className="btn btn-primario btn-bloque" to="/carrito" data-autofoco>Revisar y crear el pedido</Link>
        </>
      )}
    >
      {lineas.length === 0 ? (
        <div className="cajon-vacio">
          <ShoppingCart aria-hidden="true" />
          <p>Tu carrito está vacío.</p>
          <Link className="btn btn-secundario" to="/catalogo" onClick={onCerrar}>Ir al catálogo</Link>
        </div>
      ) : (
        <ul className="cajon-lineas">
          {lineas.map((l) => {
            const maximo = maximoPermitido(l)
            const excede = l.noDisponible || l.cantidad > maximo
            return (
              <li key={l.productoId} className={excede ? 'con-aviso' : undefined}>
                <div className="cajon-linea-cabecera">
                <FotoProducto codigo={l.codigo} className="foto-producto-mini" />
                <div className="cajon-linea-datos">
                  <strong>{l.nombre}</strong>
                  <span className="texto-suave">{l.codigo}, {dinero(l.precio)} la unidad</span>
                  {excede && <span className="error-campo">{l.noDisponible ? 'Ya no está disponible' : `Solo quedan ${l.stockDisponible}`}</span>}
                </div>
                </div>
                <div className="cajon-linea-acciones">
                  <div className="paso-cantidad" role="group" aria-label={`Cantidad de ${l.nombre}`}>
                    <button type="button" aria-label="Una unidad menos" disabled={l.cantidad <= 1}
                      onClick={() => cambiarCantidad(l.productoId, l.cantidad - 1)}><Minus size={15} aria-hidden="true" /></button>
                    <output aria-live="polite">{l.cantidad}</output>
                    <button type="button" aria-label="Una unidad más" disabled={l.cantidad >= maximo}
                      onClick={() => cambiarCantidad(l.productoId, l.cantidad + 1)}><Plus size={15} aria-hidden="true" /></button>
                  </div>
                  <span className="cajon-subtotal">{dinero(Number(l.precio || 0) * l.cantidad)}</span>
                  <button type="button" className="btn btn-fantasma btn-icono" aria-label={`Quitar ${l.nombre}`}
                    onClick={() => quitarDelCarrito(l.productoId)}><Trash2 size={16} aria-hidden="true" /></button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Cajon>
  )
}
