import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { useStoreSettings } from './storefront/lib/storeSettings'

if (typeof window !== 'undefined') {
  const path = window.location.pathname || '/';
  if (!path.startsWith('/admin') && !path.startsWith('/vendor') && !path.startsWith('/delivery')) {
    useStoreSettings.getState().load();
  }
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)

