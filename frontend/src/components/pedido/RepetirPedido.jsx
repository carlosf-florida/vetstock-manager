import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { api } from '../../api.js'
import { dinero } from '../../format.js'
import { abrirCarrito, anadirAlCarrito } from '../../carrito.js'
import { Modal } from '../ui/Superpuesto.jsx'
import { ErrorBox, Spinner } from '../Spinner.jsx'
import { useNotificaciones } from '../Notificaciones.jsx'
import FotoProducto from '../catalogo/FotoProducto.jsx'

/**
 * Repetir un pedido: el servidor propone las mismas líneas ajustadas al stock de hoy
 * (GET /api/pedidos/{id}/repetir, solo lectura). Al aceptar se añaden al carrito; el
 * pedido nuevo se crea después, con precios y stock comprobados otra vez en el servidor.
 */
export default function RepetirPedido({ pedidoId }) {
  const [abierto, setAbierto] = useState(false)
  const [propuesta, setPropuesta] = useState(null)
  const [error, setError] = useState(null)
  const { notificar } = useNotificaciones()

  useEffect(() => {
    if (!abierto) return
    setPropuesta(null)
    setError(null)
    api.get(`/api/pedidos/${pedidoId}/repetir`).then(setPropuesta).catch((err) => setError(err.message))
  }, [abierto, pedidoId])

  function anadir() {
    const fallos = []
    let anadidas = 0
    for (const l of propuesta.lineas.filter((x) => x.cantidadPropuesta > 0)) {
      const producto = { id: l.productoId, codigo: l.codigo, nombre: l.nombre, precio: l.precio, stockDisponible: l.disponible, activo: true }
      const r = anadirAlCarrito(producto, l.cantidadPropuesta)
      if (r.ok) anadidas += l.cantidadPropuesta
      else fallos.push(r.mensaje)
    }
    setAbierto(false)
    if (fallos.length) notificar({ tipo: 'error', texto: fallos.join(' '), enlace: { texto: 'Ver carrito', accion: abrirCarrito } })
    if (anadidas > 0) {
      notificar({ texto: `Se han añadido ${anadidas} ${anadidas === 1 ? 'unidad' : 'unidades'} al carrito.`, enlace: { texto: 'Ver carrito', accion: abrirCarrito } })
    }
  }

  const unidades = propuesta?.unidadesPropuestas ?? 0
  return (
    <>
      <button type="button" className="btn btn-secundario" onClick={() => setAbierto(true)}>
        <RotateCcw size={16} aria-hidden="true" /> Repetir pedido
      </button>
      <Modal
        abierto={abierto}
        titulo={`Repetir el pedido #${pedidoId}`}
        onCerrar={() => setAbierto(false)}
        ancho
        pie={(
          <>
            <button type="button" className="btn btn-secundario" onClick={() => setAbierto(false)}>Cancelar</button>
            <button type="button" className="btn btn-primario" onClick={anadir} disabled={!propuesta || unidades === 0} data-autofoco>
              {unidades === 0 ? 'Nada que añadir' : `Añadir ${unidades} ${unidades === 1 ? 'unidad' : 'unidades'} al carrito`}
            </button>
          </>
        )}
      >
        <p className="texto-suave">Las cantidades se ajustan al stock disponible ahora. No se reserva nada hasta que envíes el pedido nuevo a firma.</p>
        <ErrorBox mensaje={error} />
        {!propuesta && !error && <Spinner texto="Comprobando el stock actual…" />}
        {propuesta && (
          <div className="tabla-scroll">
            <table className="tabla">
              <thead>
                <tr><th>Producto</th><th className="num">Pedido</th><th className="num">Se añaden</th><th className="num">Precio hoy</th></tr>
              </thead>
              <tbody>
                {propuesta.lineas.map((l) => (
                  <tr key={l.productoId} className={l.motivo ? 'fila-aviso' : undefined}>
                    <td>
                      <div className="carrito-producto">
                        <FotoProducto codigo={l.codigo} className="foto-producto-mini" />
                        <div>{l.nombre}{l.motivo && <small className="error-campo">{l.motivo}</small>}</div>
                      </div>
                    </td>
                    <td className="num">{l.cantidadOriginal}</td>
                    <td className="num"><strong>{l.cantidadPropuesta}</strong></td>
                    <td className="num">{dinero(l.precio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </>
  )
}
