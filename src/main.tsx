import '@fontsource-variable/plus-jakarta-sans';
import './styles/globals.css';
import './app/i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Providers } from './app/providers';
import { initSentry } from './app/sentry';
import { neutralizeLandingHead } from './features/landing/neutralizeHead';
import { currentTenantSlug } from './lib/tenant';

initSentry();
if (currentTenantSlug() !== null) neutralizeLandingHead(document);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <Providers />
  </StrictMode>,
);
