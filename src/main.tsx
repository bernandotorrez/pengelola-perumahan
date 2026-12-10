import '@fontsource-variable/plus-jakarta-sans';
import './styles/globals.css';
import './app/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Providers } from './app/providers';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Providers />
    </StrictMode>,
  );
}
