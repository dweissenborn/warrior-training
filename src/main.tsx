import { createRoot } from 'react-dom/client'
import '@fontsource/lexend/latin-700.css'
import '@fontsource/lexend/latin-800.css'
import { App } from './app.tsx'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Application root is missing.')
createRoot(root).render(<App />)
