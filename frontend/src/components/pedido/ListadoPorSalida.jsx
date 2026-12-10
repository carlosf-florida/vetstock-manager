import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Printer } from 'lucide-react'
import { fechaCorta, kg, NOMBRE_ESTADO_PEDIDO } from '../../format.js'
import { SinDatos } from '../Spinner.jsx'
import { EsqueletoTabla } from '../ui/Esqueleto.jsx'

/**
 * Hoja de carga para el almacén: pedidos firmados y pagados, separados por su salida (asignada o
 * prevista). Al imprimir, cada salida ocupa su propia hoja con sus totales y un espacio para
 * firmar la carga. Solo muestra datos; no cambia ningún estado.
 */
export default function ListadoPorSalida({ pedidos, cargando }) {
  const [salida, setSalida] = useState('')

  const salidaDe = (p) => p.salida || p.salidaHabitualClinica
  const conSalida = pedidos.filter((p) => salidaDe(p) && p.autorizacion?.clasificacion === 'FIRMADO_Y_PAGADO')
  const salidas = [...new Set(conSalida.map(salidaDe))].sort()
  const visibles = salidas.filter((s) => !salida || s === salida)
  const ahora = new Date()
  const impreso = `${fechaCorta(ahora.toISOString())} a las ${ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`

  if (cargando) return <EsqueletoTabla filas={6} />
  if (conSalida.length === 0) {
    return <SinDatos mensaje="Todavía no hay pedidos firmados y pagados con salida." />
  }

  return (
    <div className="listado-salidas">
      <div className="listado-salidas-controles no-imprimir">
        <label className="tabla-filtro">
          <span>Salida</span>
          <select className="input" value={salida} onChange={(e) => setSalida(e.target.value)}>
            <option value="">Todas las salidas</option>
            {salidas.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <button type="button" className="btn btn-primario" onClick={() => window.print()}>
          <Printer size={16} aria-hidden="true" /> {salida ? 'Imprimir esta salida' : `Imprimir ${visibles.length} ${visibles.length === 1 ? 'hoja' : 'hojas'}`}
        </button>
        <p className="texto-suave">Cada salida se imprime en su propia hoja, con totales y espacio para firmar la carga.</p>
      </div>

      {visibles.map((s) => {
        const deLaSalida = conSalida.filter((p) => salidaDe(p) === s).sort((a, b) => a.id - b.id)
        const bultos = deLaSalida.reduce((suma, p) => suma + (p.bultosCalculados ?? 0), 0)
        const sinPeso = deLaSalida.filter((p) => p.bultosCalculados == null).length
        const peso = deLaSalida.reduce((suma, p) => suma + (p.bultosCalculados == null ? 0 : Number(p.pesoTotalKg) || 0), 0)
        return (
          <section key={s} className="tarjeta listado-salida hoja-carga">
            <header className="hoja-carga-titulo">
              <div>
                <span className="solo-imprimir hoja-carga-marca">VetStock Manager · Hoja de carga</span>
                <h2>Salida {s}</h2>
              </div>
              <span className="solo-imprimir">Impresa el {impreso}</span>
            </header>
            <dl className="hoja-carga-totales">
              <div><dt>Pedidos</dt><dd>{deLaSalida.length}</dd></div>
              <div><dt>Bultos</dt><dd>{bultos}{sinPeso > 0 ? '*' : ''}</dd></div>
              <div><dt>Peso</dt><dd>{kg(peso)} kg{sinPeso > 0 ? '*' : ''}</dd></div>
            </dl>
            {sinPeso > 0 && (
              <p className="texto-suave">* Sin contar {sinPeso} {sinPeso === 1 ? 'pedido' : 'pedidos'} con productos sin peso: revisa sus bultos antes de cargar.</p>
            )}
            <div className="tabla-scroll">
              <table className="tabla">
                <thead>
                  {/* Solo en papel: se repite en cada página para saber de qué salida es una hoja suelta */}
                  <tr className="hoja-carga-repite"><th colSpan={7}>Salida {s} · {deLaSalida.length} {deLaSalida.length === 1 ? 'pedido' : 'pedidos'} · impresa el {impreso}</th></tr>
                  <tr><th>Pedido</th><th>Clínica</th><th>Dirección de entrega</th><th>Estado</th><th className="num">Bultos</th><th className="num">Peso</th><th>Cargado</th></tr>
                </thead>
                <tbody>
                  {deLaSalida.map((p) => (
                    <tr key={p.id}>
                      <td><Link to={`/admin/pedidos/${p.id}`}>#{p.id}</Link></td>
                      <td>{p.clinicaNombre}</td>
                      <td>{p.direccionEntrega || '—'}</td>
                      <td>{NOMBRE_ESTADO_PEDIDO(p.estado)}</td>
                      <td className="num">{p.bultosCalculados ?? '—'}</td>
                      <td className="num">{p.bultosCalculados == null ? 'Faltan pesos' : `${kg(p.pesoTotalKg)} kg`}</td>
                      <td><span className="casilla-papel" role="img" aria-label="Casilla para marcar en papel" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="hoja-carga-firmas solo-imprimir">
              <span>Preparado por</span>
              <span>Cargado por</span>
              <span>Hora de salida</span>
            </div>
          </section>
        )
      })}
    </div>
  )
}
