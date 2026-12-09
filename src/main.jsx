import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import LandingPage from './components/Landing/LandingPage.jsx'
import SelfServiceOrderPage from './components/SelfService/SelfServiceOrderPage.jsx'
import BaristaGamePage from './components/Game/BaristaGamePage.jsx'

const path = window.location.pathname.replace(/\/+$/, '') || '/'

function RootRouter() {
  if (path === '/pos' || path.startsWith('/pos/')) return <App />
  if (path === '/order' || path.startsWith('/order/')) return <SelfServiceOrderPage />
  if (path === '/game' || path.startsWith('/game/')) return <BaristaGamePage />
  return <LandingPage />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootRouter />
  </StrictMode>,
)
