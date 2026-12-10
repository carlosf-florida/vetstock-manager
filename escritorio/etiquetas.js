// HTML de las etiquetas de bultos (una por página, 100 × 70 mm, tamaño habitual de etiqueta adhesiva).
// Lo usa main.js para imprimir con el diálogo del sistema. Todo el texto se escapa.

const escapar = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

function htmlEtiquetas(pedido, bultos) {
  const total = bultos.length
  const salida = pedido.salida || pedido.salidaHabitualClinica || 'Sin salida asignada'
  const etiquetas = bultos.map((b, i) => `
    <section class="etiqueta">
      <header><span class="marca">VetStock</span><span>Pedido <strong>#${escapar(pedido.id)}</strong></span></header>
      <div class="bulto">${escapar(b.identificador)}</div>
      <div class="cuenta">Bulto ${i + 1} de ${total}</div>
      <div class="destino">
        <strong>${escapar(pedido.clinicaNombre)}</strong>
        <span>${escapar(pedido.direccionEntrega)}</span>
      </div>
      <footer>Salida: <strong>${escapar(salida)}</strong></footer>
    </section>`).join('')

  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Etiquetas pedido ${escapar(pedido.id)}</title>
<style>
  @page { size: 100mm 70mm; margin: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: "Segoe UI", system-ui, sans-serif; color: #000; }
  .etiqueta { width: 100mm; height: 70mm; padding: 4mm 5mm; display: flex; flex-direction: column; gap: 1.5mm; page-break-after: always; }
  .etiqueta:last-child { page-break-after: auto; }
  header { display: flex; justify-content: space-between; font-size: 10pt; border-bottom: 0.6mm solid #000; padding-bottom: 1.5mm; }
  .marca { font-weight: 800; letter-spacing: 0.02em; }
  .bulto { font-size: 22pt; font-weight: 800; line-height: 1.05; word-break: break-all; }
  .cuenta { font-size: 11pt; font-weight: 600; }
  .destino { display: flex; flex-direction: column; font-size: 10pt; flex: 1; }
  .destino strong { font-size: 12pt; }
  footer { font-size: 11pt; border-top: 0.4mm solid #000; padding-top: 1.5mm; }
</style></head><body>${etiquetas}</body></html>`
}

module.exports = { htmlEtiquetas, escapar }
