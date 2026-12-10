import { Package } from 'lucide-react'

// Ilustraciones de los productos de la demo, en public/images/productos/<código>.svg.
// Un producto nuevo sin ilustración muestra un recuadro neutro con un icono.
const CON_IMAGEN = new Set([
  'MED-001', 'MED-002', 'MED-003', 'MED-004',
  'CLI-001', 'CLI-002', 'CLI-003', 'CLI-004',
  'HIG-001', 'HIG-002', 'ALI-001', 'ALI-002',
])

export function imagenProducto(codigo) {
  return CON_IMAGEN.has(codigo) ? `/images/productos/${codigo}.svg` : null
}

/** Imagen decorativa: el nombre del producto siempre aparece en texto junto a ella. */
export default function FotoProducto({ codigo, className = '' }) {
  const src = imagenProducto(codigo)
  return (
    <div className={`foto-producto ${className}`.trim()} aria-hidden="true">
      {src ? <img src={src} alt="" loading="lazy" decoding="async" width="400" height="300" /> : <Package size={28} strokeWidth={1.6} />}
    </div>
  )
}
