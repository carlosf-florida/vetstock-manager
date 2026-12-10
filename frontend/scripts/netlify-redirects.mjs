// Genera dist/_redirects para Netlify: las llamadas a /api se reenvían (proxy) al backend en AWS EC2.
// Así el navegador solo ve el dominio de Netlify y la cookie de sesión funciona sin cambios.
// Netlify aplica _redirects antes que las reglas de netlify.toml, así que /api no cae en index.html.
import { writeFileSync } from 'node:fs'

const origen = (process.env.VETSTOCK_API_ORIGEN || '').trim().replace(/\/+$/, '')

if (!/^https:\/\/[^/\s]+$/.test(origen)) {
  console.error('Falta VETSTOCK_API_ORIGEN (por ejemplo https://3-120-45-67.sslip.io).')
  console.error('Defínela en Netlify: Site configuration > Environment variables. Debe empezar por https://.')
  process.exit(1)
}

writeFileSync('dist/_redirects', `/api/*  ${origen}/api/:splat  200\n`)
console.log(`Proxy de Netlify: /api/* -> ${origen}/api/*`)
