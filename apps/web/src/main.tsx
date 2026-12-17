import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import '@fontsource-variable/instrument-sans';
import '@fontsource/wix-madefor-display/latin-500.css';
import '@fontsource/wix-madefor-display/latin-600.css';
import '@fontsource/source-code-pro/latin-500.css';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element missing');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
