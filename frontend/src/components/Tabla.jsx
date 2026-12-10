import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { SinDatos } from './Spinner.jsx'
import { EsqueletoTabla } from './ui/Esqueleto.jsx'

/**
 * Tabla genérica con búsqueda de texto, filtros y paginación en cliente.
 * columns: [{ key, label, render?(fila), soloEscritorio? }]
 * busquedaCampos: claves de la fila (o función) sobre las que busca el texto.
 * filtros: [{ etiqueta, valor, setValor, opciones:[{value,label}], cumple(fila, valor) }]
 * filtrosExternosActivos / onLimpiarExternos: filtros que la página tiene fuera de la tabla (fechas, vistas).
 */
export default function Tabla({
  columns,
  filas,
  claveFila = (f, i) => i,
  busquedaCampos = [],
  busquedaValor = '',
  onBusqueda = null,
  placeholderBusqueda = 'Buscar…',
  filtros = [],
  tamanoPagina = 10,
  textoVacio = 'No hay datos para mostrar.',
  cargando = false,
  filtrosExternosActivos = false,
  onLimpiarExternos = null,
}) {
  const [pagina, setPagina] = useState(1)

  useEffect(() => { setPagina(1) }, [filas, busquedaValor, JSON.stringify(filtros.map(f => f.valor))])

  const filtradas = useMemo(() => {
    let salida = filas
    const texto = busquedaValor.trim().toLowerCase()
    if (texto) {
      salida = salida.filter((f) =>
        busquedaCampos.some((campo) => {
          const valor = typeof campo === 'function' ? campo(f) : f[campo]
          return String(valor ?? '').toLowerCase().includes(texto)
        }),
      )
    }
    for (const f of filtros) {
      if (f.valor !== '' && f.valor != null && f.cumple) {
        salida = salida.filter((fila) => f.cumple(fila, f.valor))
      }
    }
    return salida
  }, [filas, busquedaValor, filtros, busquedaCampos])

  const paginas = Math.max(1, Math.ceil(filtradas.length / tamanoPagina))
  const paginaSegura = Math.min(pagina, paginas)
  const visibles = filtradas.slice((paginaSegura - 1) * tamanoPagina, paginaSegura * tamanoPagina)

  const hayFiltros = filtrosExternosActivos || busquedaValor.trim() !== '' || filtros.some((f) => f.valor !== '' && f.valor != null)
  function limpiarFiltros() {
    onBusqueda?.('')
    filtros.forEach((f) => f.setValor(''))
    onLimpiarExternos?.()
  }

  return (
    <div className="tabla-zona">
      {(onBusqueda || filtros.length > 0) && (
        <div className="tabla-controles">
          {onBusqueda && (
            <div className="input-con-icono">
              <Search size={16} aria-hidden="true" />
              <input
              type="search"
              className="input"
              placeholder={placeholderBusqueda}
              value={busquedaValor}
              onChange={(e) => onBusqueda(e.target.value)}
              aria-label={placeholderBusqueda}
            />
            </div>
          )}
          {filtros.map((f) => (
            <label key={f.etiqueta} className="tabla-filtro">
              <span>{f.etiqueta}</span>
              <select
                className="input"
                value={f.valor}
                onChange={(e) => f.setValor(e.target.value)}
              >
                {f.opciones.map((op) => (
                  <option key={String(op.value)} value={op.value}>{op.label}</option>
                ))}
              </select>
            </label>
          ))}
          {hayFiltros && (
            <button type="button" className="btn btn-secundario tabla-limpiar" onClick={limpiarFiltros}>Limpiar filtros</button>
          )}
        </div>
      )}

      {cargando ? (
        <EsqueletoTabla />
      ) : visibles.length === 0 ? (
        // «No hay datos» y «no hay resultados» son situaciones distintas
        <SinDatos mensaje={hayFiltros ? 'Ningún registro coincide con estos filtros.' : textoVacio} />
      ) : (
        <div className="tabla-scroll">
          <table className="tabla tabla-tarjetas">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={c.soloEscritorio ? 'solo-escritorio' : ''}>{c.label || <span className="solo-lector">Acciones</span>}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibles.map((fila, i) => (
                <tr key={claveFila(fila, i)}>
                  {columns.map((c) => (
                    <td key={c.key} className={c.soloEscritorio ? 'solo-escritorio' : ''} data-etiqueta={c.label}>
                      <div className="celda">{c.render ? c.render(fila) : String(fila[c.key] ?? '—')}</div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {paginas > 1 && !cargando && visibles.length > 0 && (
        <div className="paginacion">
          <button type="button" className="btn btn-secundario" disabled={paginaSegura <= 1} onClick={() => setPagina(paginaSegura - 1)}>
            <ChevronLeft size={16} aria-hidden="true" /> Anterior
          </button>
          <span>Página {paginaSegura} de {paginas} ({filtradas.length} registros)</span>
          <button type="button" className="btn btn-secundario" disabled={paginaSegura >= paginas} onClick={() => setPagina(paginaSegura + 1)}>
            Siguiente <ChevronRight size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  )
}
