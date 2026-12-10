// Pantalla local: sin conexión con el servidor o cambio de su dirección (menú Archivo › Servidor…)
const parametros = new URLSearchParams(location.search)
const servidor = parametros.get('servidor') || ''
const configurar = parametros.get('configurar') === '1'

document.getElementById('servidor').textContent = servidor
document.getElementById('url').value = servidor
if (configurar) {
  document.getElementById('titulo').textContent = 'Servidor de VetStock'
  document.getElementById('texto').textContent = 'Dirección donde está la web de VetStock: en este equipo, http://localhost:5173; en la nube, la dirección de Netlify.'
}

document.getElementById('form').addEventListener('submit', async (e) => {
  e.preventDefault()
  const error = document.getElementById('error')
  error.textContent = ''
  const r = await window.vetstockEscritorio.guardarServidor(document.getElementById('url').value)
  if (!r.ok) error.textContent = r.error
})

document.getElementById('reintentar').addEventListener('click', () => window.vetstockEscritorio.reintentar())
