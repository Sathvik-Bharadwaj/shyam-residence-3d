import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './materials.furniture';
import './materials.facade';
import './materials.context';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
