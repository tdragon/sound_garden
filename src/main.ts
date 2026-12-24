import './styles.css'
import { mountGarden } from './garden'

mountGarden(action => {
  document.dispatchEvent(new CustomEvent('garden-action', { detail: action }))
})
