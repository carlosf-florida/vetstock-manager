// Service worker mínimo para que la web se pueda instalar como aplicación (PWA).
// No guarda nada en caché: los pedidos, el stock y la sesión siempre vienen del servidor.
// Solo responde a la navegación entre páginas; la API y los recursos van directos a la red.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (evento) => evento.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (evento) => {
  if (evento.request.mode !== 'navigate') return
  evento.respondWith(
    fetch(evento.request).catch(() => new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">' +
      '<title>VetStock Manager</title><body style="font-family:system-ui;padding:2rem;color:#15232d">' +
      '<h1 style="color:#0f3a5f">Sin conexión</h1><p>VetStock Manager necesita conexión para mostrar pedidos y stock actualizados. ' +
      'Comprueba la red y vuelve a intentarlo.</p></body>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
    )),
  )
})
