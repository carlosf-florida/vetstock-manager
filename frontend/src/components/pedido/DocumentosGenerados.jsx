import { useEffect, useState } from 'react'
import { Download, FileText, Receipt } from 'lucide-react'
import { api, descargarArchivo } from '../../api.js'
import { ErrorBox } from '../Spinner.jsx'

const ICONOS = { FACTURA: Receipt, PEDIDO: FileText }

/**
 * Factura y hoja de pedido en PDF. El servidor las genera cuando el pedido está pagado y
 * firmado; hasta entonces la lista llega vacía y se muestra `vacio` (o nada).
 */
export default function DocumentosGenerados({ pedidoId, vacio = null }) {
  const [documentos, setDocumentos] = useState([])
  const [error, setError] = useState(null)
  const [descargando, setDescargando] = useState(null)

  useEffect(() => {
    let activo = true
    api.get(`/api/pedidos/${pedidoId}/documentos-generados`)
      .then((datos) => { if (activo) setDocumentos(Array.isArray(datos) ? datos : []) })
      .catch((err) => { if (activo) setError(err.message) })
    return () => { activo = false }
  }, [pedidoId])

  async function descargar(doc) {
    setDescargando(doc.tipo)
    setError(null)
    try {
      await descargarArchivo(doc.url, doc.nombreArchivo)
    } catch (err) {
      setError(`No se ha podido descargar ${doc.titulo.toLowerCase()}: ${err.message}`)
    } finally {
      setDescargando(null)
    }
  }

  if (error) return <ErrorBox mensaje={error} />
  if (documentos.length === 0) return vacio

  return (
    <ul className="docs-generados">
      {documentos.map((d) => {
        const Icono = ICONOS[d.tipo] || FileText
        return (
          <li key={d.tipo} className="doc-generado">
            <Icono size={22} aria-hidden="true" className="doc-generado-icono" />
            <div className="doc-generado-texto">
              <strong>{d.titulo}</strong>
              <span>{d.nombreArchivo}</span>
            </div>
            <button type="button" className="btn btn-mini btn-secundario" onClick={() => descargar(d)}
                    disabled={descargando === d.tipo}>
              <Download size={15} aria-hidden="true" /> {descargando === d.tipo ? 'Descargando…' : 'Descargar PDF'}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
