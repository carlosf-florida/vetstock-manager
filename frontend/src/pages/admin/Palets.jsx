import { lazy, Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Truck } from 'lucide-react'
import { api } from '../../api.js'
import { fecha, NOMBRE_ESTADO_PEDIDO } from '../../format.js'
import { useNotificaciones } from '../../components/Notificaciones.jsx'
import { ErrorBox, SinDatos } from '../../components/Spinner.jsx'
import { EsqueletoTabla } from '../../components/ui/Esqueleto.jsx'
import { Confirmacion } from '../../components/ui/Superpuesto.jsx'

// La vista 3D (three.js) se descarga solo al abrir el contenido de un palet
const Palet3D = lazy(() => import('../../components/tres/Palet3D.jsx'))

/**
 * Qué impide cerrar un palet (misma regla que el servidor): estar vacío o tener pedidos sin expedir.
 * Expedir el palet solo registra la salida del camión; el stock lo descuenta cada pedido al expedirse.
 */
function bloqueoExpedicion(palet) {
  const bultos = palet.bultos || []
  if (bultos.length === 0) return { texto: 'Sin bultos: no hay nada que expedir.' }
  const pendientes = [...new Set(bultos.filter((b) => b.estadoPedido !== 'EXPEDIDO').map((b) => b.pedidoId))].sort((a, b) => a - b)
  if (pendientes.length) return { texto: 'Expide antes sus pedidos:', pedidos: pendientes }
  return null
}

export default function AdminPalets() {
  const [palets, setPalets] = useState(null)
  const [destinos, setDestinos] = useState([])
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(null)
  const { notificar } = useNotificaciones()

  const [form, setForm] = useState({ identificador: '', destinoId: '' })
  const [errores, setErrores] = useState({})
  const [guardando, setGuardando] = useState(false)
  const [detalleId, setDetalleId] = useState(null)
  const [expidiendo, setExpidiendo] = useState(null)
  const [ocupado, setOcupado] = useState(false)

  async function cargar() {
    setError(null)
    try {
      const [p, d] = await Promise.all([api.get('/api/palets'), api.get('/api/destinos')])
      setPalets(Array.isArray(p) ? p : [])
      setDestinos(Array.isArray(d) ? d : [])
    } catch (err) {
      setError(err.message)
      setPalets(null)
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => { cargar() }, [])

  async function crear(e) {
    e.preventDefault()
    const errs = {}
    if (!form.identificador.trim()) errs.identificador = 'Escribe un identificador para el palet.'
    if (!form.destinoId) errs.destinoId = 'Elige la salida del palet.'
    setErrores(errs)
    if (Object.keys(errs).length) return
    setGuardando(true)
    setError(null)
    try {
      await api.post('/api/palets', { identificador: form.identificador.trim(), destinoId: Number(form.destinoId) })
      notificar({ texto: `Palet ${form.identificador.trim()} creado.` })
      setForm({ identificador: '', destinoId: '' })
      cargar()
    } catch (err) {
      setError(err.message)
    } finally {
      setGuardando(false)
    }
  }

  async function expedir() {
    const palet = expidiendo
    setOcupado(true)
    try {
      await api.patch(`/api/palets/${palet.id}/expedir`)
      notificar({ texto: `Palet ${palet.identificador} expedido.` })
      setExpidiendo(null)
      cargar()
    } catch (err) {
      notificar({ tipo: 'error', texto: err.message })
      setExpidiendo(null)
    } finally {
      setOcupado(false)
    }
  }

  const detalle = palets?.find((p) => p.id === detalleId)

  return (
    <section>
      <h1>Palets de expedición</h1>
      <p className="texto-suave">
        Agrupa los bultos que salen juntos en el mismo camión. Cuando todos sus pedidos están expedidos,
        cierra el palet con <strong>Expedir palet</strong> para registrar la hora de salida.
      </p>

      <ErrorBox mensaje={error} onReintentar={cargar} />

      <div className="tarjeta">
        <h2>Crear palet</h2>
        <form onSubmit={crear} noValidate>
          <div className="campo-trio">
            <label className="campo">
              <span>Identificador *</span>
              <input className="input" value={form.identificador} onChange={(e) => setForm({ ...form, identificador: e.target.value })} placeholder="PALET-0001" />
              {errores.identificador && <small className="error-campo">{errores.identificador}</small>}
            </label>
            <label className="campo">
              <span>Salida *</span>
              <select className="input" value={form.destinoId} onChange={(e) => setForm({ ...form, destinoId: e.target.value })}>
                <option value="">Elige una salida</option>
                {destinos.map((d) => <option key={d.id} value={d.id}>{d.etiqueta || d.nombre}</option>)}
              </select>
              {errores.destinoId && <small className="error-campo">{errores.destinoId}</small>}
            </label>
          </div>
          <button type="submit" className="btn btn-primario" disabled={guardando}>
            {guardando ? 'Creando…' : 'Crear palet'}
          </button>
        </form>
        <p className="texto-suave">¿Falta una salida? Créala en <Link to="/admin/destinos">Salidas</Link>. En un palet solo caben bultos de pedidos con su misma salida.</p>
      </div>

      <h2>Palets</h2>
      {cargando ? <EsqueletoTabla filas={4} /> : !palets || palets.length === 0 ? (
        <SinDatos mensaje="Todavía no hay palets creados." />
      ) : (
        <div className="tabla-scroll">
          <table className="tabla">
            <thead>
              <tr><th>Identificador</th><th>Salida</th><th className="num">Bultos</th><th>Expedición</th><th><span className="solo-lector">Acciones</span></th></tr>
            </thead>
            <tbody>
              {palets.map((p) => {
                const bloqueo = p.fechaExpedicion ? null : bloqueoExpedicion(p)
                return (
                  <tr key={p.id}>
                    <td><strong>{p.identificador}</strong></td>
                    <td>{p.destinoEtiqueta || p.destinoNombre || `Salida #${p.destinoId}`}</td>
                    <td className="num">{p.bultos?.length ?? 0}</td>
                    <td>
                      {p.fechaExpedicion ? (
                        <span className="etiqueta est-pago-confirmado">Expedido {fecha(p.fechaExpedicion)}</span>
                      ) : bloqueo ? (
                        <small className="texto-suave">
                          {bloqueo.texto}{' '}
                          {bloqueo.pedidos?.map((id, i) => <span key={id}>{i > 0 && ', '}<Link to={`/admin/pedidos/${id}`}>#{id}</Link></span>)}
                        </small>
                      ) : (
                        <span className="etiqueta est-pago-pendiente">Listo para salir</span>
                      )}
                    </td>
                    <td className="acciones-celda">
                      <button type="button" className="btn btn-mini btn-secundario" onClick={() => setDetalleId(detalleId === p.id ? null : p.id)}>
                        {detalleId === p.id ? 'Ocultar' : 'Ver contenido'}
                      </button>
                      {!p.fechaExpedicion && (
                        <button type="button" className="btn btn-mini btn-primario" disabled={Boolean(bloqueo)}
                          title={bloqueo ? bloqueo.texto + (bloqueo.pedidos ? ' ' + bloqueo.pedidos.map((id) => '#' + id).join(', ') : '') : undefined}
                          onClick={() => setExpidiendo(p)}>
                          <Truck size={14} aria-hidden="true" /> Expedir palet
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {detalle && (
        <div className="tarjeta">
          <h2>Palet {detalle.identificador} · salida {detalle.destinoEtiqueta || detalle.destinoNombre}</h2>
          {(detalle.bultos || []).length === 0 ? (
            <SinDatos mensaje="Este palet no tiene bultos todavía. Asígnalos desde la sección Bultos." />
          ) : (
            <>
            <Suspense fallback={<div className="vista3d-lienzo vista3d-cargando">Cargando vista 3D…</div>}>
              <Palet3D bultos={detalle.bultos} />
            </Suspense>
            <div className="tabla-scroll">
              <table className="tabla">
                <thead>
                  <tr><th>Bulto</th><th>Pedido</th><th>Clínica</th><th>Estado del pedido</th></tr>
                </thead>
                <tbody>
                  {detalle.bultos.map((b) => (
                    <tr key={b.id}>
                      <td>{b.identificador}</td>
                      <td>{b.pedidoId ? <Link to={`/admin/pedidos/${b.pedidoId}`}>#{b.pedidoId}</Link> : '—'}</td>
                      <td>{b.clinicaNombre || '—'}</td>
                      <td>{b.estadoPedido ? NOMBRE_ESTADO_PEDIDO(b.estadoPedido) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}

      <Confirmacion
        abierto={Boolean(expidiendo)}
        titulo={`Expedir el palet ${expidiendo?.identificador || ''}`}
        texto={`Se registra la salida del palet con ${expidiendo?.bultos?.length ?? 0} bultos hacia ${expidiendo?.destinoEtiqueta || expidiendo?.destinoNombre || 'su salida'}. Después ya no se pueden añadir ni quitar bultos. El stock no cambia: se descontó al expedir cada pedido.`}
        accion="Expedir palet"
        ocupado={ocupado}
        onConfirmar={expedir}
        onCerrar={() => setExpidiendo(null)}
      />
    </section>
  )
}
