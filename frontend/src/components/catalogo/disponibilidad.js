import { CircleCheck, CircleOff, TriangleAlert } from 'lucide-react'

/**
 * Cómo se muestra la disponibilidad de un producto en el catálogo y en su ficha.
 * clave: retirado | sin-stock | pocas | con-stock. Solo con «pocas» o «con-stock» se puede añadir al carrito.
 */
export function disponibilidad(p) {
  if (p.activo === false) return { clave: 'retirado', texto: 'No disponible', clase: 'est-cancelado', Icono: CircleOff }
  const stock = Number(p.stockDisponible)
  if (!(stock > 0)) return { clave: 'sin-stock', texto: 'Sin stock', clase: 'est-neutro', Icono: CircleOff }
  if (p.stockMinimo != null && stock <= Number(p.stockMinimo)) {
    return { clave: 'pocas', texto: `Quedan ${stock}`, clase: 'est-pago-pendiente', Icono: TriangleAlert }
  }
  return { clave: 'con-stock', texto: `${stock} disponibles`, clase: 'est-firmado', Icono: CircleCheck }
}

export const sePuedePedir = (p) => ['con-stock', 'pocas'].includes(disponibilidad(p).clave)
