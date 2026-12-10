import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App.jsx'
import { AuthProvider } from './auth.jsx'
import { NotificacionesProvider } from './components/Notificaciones.jsx'
import '@fontsource-variable/manrope'
import './styles.css'
import { iniciarPwa } from './pwa.js'
import { vigilarZonasDesplazables } from './zonasDesplazables.js'

iniciarPwa()
vigilarZonasDesplazables()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <NotificacionesProvider>
          <App />
        </NotificacionesProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
