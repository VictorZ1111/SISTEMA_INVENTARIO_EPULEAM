import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './global.css'
import App from './App.tsx'
import './estilos/tema-oscuro.css'
import './estilos/responsivo.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
