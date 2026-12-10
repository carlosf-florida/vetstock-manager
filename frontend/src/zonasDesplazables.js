// Accesibilidad (WCAG 2.1.1, teclado): una tabla más ancha que la pantalla se desplaza en
// horizontal dentro de su zona `.tabla-scroll`. Para poder desplazarla sin ratón, la zona tiene
// que poder recibir el foco (Tab y luego las flechas) y tener un nombre para el lector de pantalla.
// En lugar de repetirlo en cada tabla, se vigila la página: solo las zonas que de verdad se
// desbordan reciben tabindex, role="region" y un nombre sacado del encabezado más cercano.

const MARCA = 'data-zona-auto'

function encabezadoCercano(zona) {
  const tabla = zona.querySelector('table')
  const propio = tabla?.querySelector('caption')?.textContent || tabla?.getAttribute('aria-label')
  if (propio && propio.trim()) return propio.trim()
  for (let nodo = zona; nodo && nodo !== document.body; nodo = nodo.parentElement) {
    for (let previo = nodo.previousElementSibling; previo; previo = previo.previousElementSibling) {
      const h = previo.matches('h1, h2, h3') ? previo : previo.querySelector('h1, h2, h3')
      if (h && h.textContent.trim()) return h.textContent.trim()
    }
  }
  return 'Tabla'
}

function revisar() {
  document.querySelectorAll('.tabla-scroll').forEach((zona) => {
    const desplazable = zona.scrollWidth > zona.clientWidth + 1
    const automatica = zona.hasAttribute(MARCA)
    if (desplazable && !zona.hasAttribute('tabindex')) {
      zona.setAttribute('tabindex', '0')
      zona.setAttribute('role', 'region')
      zona.setAttribute('aria-label', `${encabezadoCercano(zona)} (tabla desplazable)`)
      zona.setAttribute(MARCA, '')
    } else if (!desplazable && automatica) {
      ;['tabindex', 'role', 'aria-label', MARCA].forEach((a) => zona.removeAttribute(a))
    }
  })
}

export function vigilarZonasDesplazables() {
  let pendiente = false
  const programar = () => {
    if (pendiente) return
    pendiente = true
    requestAnimationFrame(() => { pendiente = false; revisar() })
  }
  // Solo cambios de nodos (no de atributos): así lo que hace revisar() no vuelve a dispararlo
  new MutationObserver(programar).observe(document.body, { childList: true, subtree: true })
  window.addEventListener('resize', programar)
  programar()
}
