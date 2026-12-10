import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { attachCloud } from './firebaseLink';
import { applyTheme, readTheme } from './theme';
import './styles.css';

applyTheme(readTheme());
attachCloud();

const root = document.getElementById('root');
if (!root) throw new Error('Falta el nodo raíz.');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
