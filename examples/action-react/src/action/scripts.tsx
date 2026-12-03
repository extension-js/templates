import {createRoot} from 'react-dom/client'
import ActionApp from './ActionApp'
import './styles.css'

console.log('[From the action popup context] Hello from the action popup!')

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Action popup root element not found')
}

createRoot(rootElement).render(<ActionApp />)
