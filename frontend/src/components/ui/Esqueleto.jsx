// Marcadores de carga con la forma del contenido que va a aparecer
export function EsqueletoTabla({ filas = 5 }) {
  return (
    <div className="esqueleto-tabla" role="status" aria-label="Cargando datos">
      {Array.from({ length: filas }, (_, i) => (
        <div className="esqueleto-fila" key={i} aria-hidden="true">
          <span className="esqueleto" style={{ width: '70%' }} />
          <span className="esqueleto" style={{ width: `${55 + ((i * 17) % 40)}%` }} />
          <span className="esqueleto" style={{ width: '60%' }} />
          <span className="esqueleto" style={{ width: '45%' }} />
        </div>
      ))}
    </div>
  )
}

export function EsqueletoTarjetas({ cantidad = 6 }) {
  return (
    <div className="esqueleto-tarjetas" role="status" aria-label="Cargando">
      {Array.from({ length: cantidad }, (_, i) => (
        <div className="esqueleto-tarjeta" key={i} aria-hidden="true">
          <span className="esqueleto" style={{ width: '35%' }} />
          <span className="esqueleto" style={{ width: '80%', height: '1.1rem' }} />
          <span className="esqueleto" style={{ width: '95%' }} />
          <span className="esqueleto" style={{ width: '50%', height: '1.4rem', marginTop: '0.4rem' }} />
        </div>
      ))}
    </div>
  )
}
