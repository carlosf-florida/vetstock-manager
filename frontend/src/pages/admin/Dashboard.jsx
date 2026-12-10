import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle, ArrowRight, CircleCheck, Clock, CreditCard, Package, PackageCheck, Signature, Truck, Warehouse,
} from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../../api.js'
import { dinero, fechaCorta } from '../../format.js'
import { ErrorBox, SinDatos } from '../../components/Spinner.jsx'
import { BadgeEstadoPedido } from '../../components/Badges.jsx'
import { EsqueletoTabla, EsqueletoTarjetas } from '../../components/ui/Esqueleto.jsx'

/**
 * Panel de administración. Las cifras vienen calculadas del servidor (/api/dashboard/kpis):
 * aquí solo se muestran. Cada indicador abre la lista de pedidos con el mismo criterio.
 */
export default function AdminDashboard() {
  const [kpis, setKpis] = useState(null)
  const [resumen, setResumen] = useState(null)
  const [error, setError] = useState(null)
  const [cargando, setCargando] = useState(true)

  async function cargar() {
    setCargando(true)
    setError(null)
    try {
      const [k, r] = await Promise.all([api.get('/api/dashboard/kpis'), api.get('/api/dashboard')])
      setKpis(k)
      setResumen(r)
    } catch (err) {
      setError(err.message)
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => { cargar() }, [])

  if (cargando) {
    return (
      <section>
        <h1>Resumen</h1>
        <EsqueletoTarjetas cantidad={7} />
        <EsqueletoTabla filas={5} />
      </section>
    )
  }
  if (error) return <ErrorBox mensaje={error} onReintentar={cargar} />
  if (!kpis) return <SinDatos mensaje="No se ha podido cargar el resumen." />

  const cola = [
    { etiqueta: 'Por firmar', valor: kpis.porFirmar, Icono: Signature, enlace: '/admin/pedidos?situacion=FIRMA' },
    { etiqueta: 'Pagados esperando firma', valor: kpis.pagadosPendientesFirma, Icono: Signature, enlace: '/admin/pedidos?vista=PAGADO_PENDIENTE_FIRMA' },
    { etiqueta: 'Pendientes de pago', valor: kpis.pendientesPago, Icono: CreditCard, enlace: '/admin/pedidos?situacion=PAGO' },
    { etiqueta: 'Listos para preparar', valor: kpis.listosPreparar, Icono: Warehouse, enlace: '/admin/pedidos?situacion=LISTO', destacada: true },
    { etiqueta: 'En preparación', valor: kpis.enPreparacion, Icono: Package, enlace: '/admin/pedidos?estado=EN_PREPARACION' },
    { etiqueta: 'Preparados', valor: kpis.preparados, Icono: PackageCheck, enlace: '/admin/pedidos?estado=PREPARADO' },
    { etiqueta: 'Expedidos (30 días)', valor: kpis.expedidos30Dias, Icono: Truck, enlace: '/admin/pedidos?estado=EXPEDIDO' },
  ]
  const reservas = kpis.reservasPorCaducar || []
  const stock = kpis.stockCritico || []
  const ultimos = resumen?.ultimosPedidos || []

  return (
    <section className="panel-admin">
      <h1>Resumen</h1>
      <p className="texto-suave">Lo que espera a la distribuidora hoy. Las cifras las calcula el servidor con las mismas reglas que las listas.</p>

      <h2 className="panel-subtitulo">Cola de trabajo</h2>
      <div className="rejilla-tarjetas">
        {cola.map(({ etiqueta, valor, Icono, enlace, destacada }) => (
          <Link key={etiqueta} to={enlace} className={'tarjeta tarjeta-metrica' + (destacada ? ' metrica-destacada' : '')}>
            <span className="metrica-icono"><Icono size={18} aria-hidden="true" /></span>
            <span className="metrica-valor">{valor ?? 0}</span>
            <span className="metrica-etiqueta">{etiqueta}</span>
          </Link>
        ))}
      </div>

      <div className="panel-dos">
        <div className="tarjeta">
          <h2 className="titulo-con-icono"><Clock aria-hidden="true" /> Reservas que caducan en 24 h</h2>
          <p className="texto-suave">Pedidos sin pagar con stock reservado. Si no se paga antes del plazo de {kpis.horasCaducidadReserva} h, se cancelan y el stock vuelve al catálogo.</p>
          {reservas.length === 0 ? (
            <p className="panel-vacio"><CircleCheck size={18} aria-hidden="true" /> Ninguna reserva caduca en las próximas 24 horas.</p>
          ) : (
            <ul className="panel-lista">
              {reservas.map((r) => (
                <li key={r.id}>
                  <Link to={`/admin/pedidos/${r.id}`}>Pedido #{r.id}</Link>
                  <span>{r.clinica}</span>
                  <span className="panel-lista-dato aviso">caduca {fechaCorta(r.caducaEl)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="tarjeta">
          <h2 className="titulo-con-icono"><AlertTriangle aria-hidden="true" /> Stock crítico</h2>
          <p className="texto-suave">Productos con el disponible en su mínimo o por debajo.</p>
          {stock.length === 0 ? (
            <p className="panel-vacio"><CircleCheck size={18} aria-hidden="true" /> Todo el catálogo está por encima de su mínimo.</p>
          ) : (
            <ul className="panel-lista">
              {stock.map((p) => (
                <li key={p.id}>
                  <span><strong>{p.nombre}</strong> <small className="texto-suave">{p.codigo}</small></span>
                  <span className="panel-lista-dato peligro">{p.disponible} disponibles · mínimo {p.minimo}</span>
                </li>
              ))}
            </ul>
          )}
          <p><Link to="/admin/stock" className="enlace-flecha">Ir a stock <ArrowRight size={16} aria-hidden="true" /></Link></p>
        </div>
      </div>

      <div className="panel-dos">
        <GraficoImporte titulo="Importe por salida" columna="Salida" datos={kpis.volumenPorSalida} />
        <GraficoImporte titulo="Importe por clínica" columna="Clínica" datos={kpis.volumenPorClinica} />
      </div>

      <h2>Últimos pedidos</h2>
      {ultimos.length === 0 ? (
        <SinDatos mensaje="Todavía no hay pedidos registrados." />
      ) : (
        <div className="tabla-scroll">
          <table className="tabla">
            <thead>
              <tr><th>Nº</th><th>Clínica</th><th>Fecha</th><th>Estado</th><th className="num">Total</th><th><span className="solo-lector">Acciones</span></th></tr>
            </thead>
            <tbody>
              {ultimos.map((p) => (
                <tr key={p.id}>
                  <td>#{p.id}</td>
                  <td>{p.clinicaNombre}</td>
                  <td>{fechaCorta(p.fechaCreacion)}</td>
                  <td><BadgeEstadoPedido estado={p.estado} /></td>
                  <td className="num">{dinero(p.total)}</td>
                  <td><Link className="btn btn-mini btn-secundario" to={`/admin/pedidos/${p.id}`}>Gestionar</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p><Link to="/admin/pedidos" className="btn btn-secundario">Ver todos los pedidos</Link></p>
    </section>
  )
}

/**
 * Barras horizontales de una sola serie (importe de pedidos en curso o expedidos, sin
 * borradores ni cancelados). Un solo color: el título nombra la serie y no hace falta leyenda.
 * Debajo, la misma información en tabla para quien no pueda leer el gráfico.
 */
function GraficoImporte({ titulo, columna, datos }) {
  const filas = (datos || []).map((d) => ({ ...d, importe: Number(d.importe) || 0 }))
  const alto = Math.max(140, filas.length * 38 + 40)
  return (
    <div className="tarjeta grafico">
      <h2>{titulo}</h2>
      <p className="texto-suave">Pedidos en curso o expedidos. No incluye borradores ni cancelados.</p>
      {filas.length === 0 ? (
        <p className="panel-vacio">Todavía no hay pedidos con importe.</p>
      ) : (
        <>
          <div style={{ width: '100%', height: alto }} aria-hidden="true">
            <ResponsiveContainer>
              <BarChart accessibilityLayer={false} data={filas} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap={8}>
                <CartesianGrid horizontal={false} stroke="var(--linea-suave)" />
                <XAxis type="number" tickFormatter={(v) => `${Math.round(v)} €`} tick={{ fill: 'var(--texto-suave)', fontSize: 12 }}
                  axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="nombre" width={150} tick={{ fill: 'var(--texto)', fontSize: 12 }}
                  axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: 'var(--tinta-100)' }} content={<TooltipImporte />} />
                <Bar dataKey="importe" fill="var(--tinta)" radius={[0, 4, 4, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="grafico-tabla">
            <summary>Ver como tabla</summary>
            <table className="tabla">
              <thead><tr><th>{columna}</th><th className="num">Pedidos</th><th className="num">Importe</th></tr></thead>
              <tbody>
                {filas.map((f) => <tr key={f.nombre}><td>{f.nombre}</td><td className="num">{f.pedidos}</td><td className="num">{dinero(f.importe)}</td></tr>)}
              </tbody>
            </table>
          </details>
        </>
      )}
    </div>
  )
}

function TooltipImporte({ active, payload }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="grafico-tooltip">
      <strong>{d.nombre}</strong>
      <span>{dinero(d.importe)} · {d.pedidos} {d.pedidos === 1 ? 'pedido' : 'pedidos'}</span>
    </div>
  )
}
