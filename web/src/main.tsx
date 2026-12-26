import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { allSharedArtUrls } from '@art/index';
import { scheduleArtCacheWarmup } from '@storage/index';
import { App } from '@ui/App';
import './index.css';

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found.');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD) {
  scheduleArtCacheWarmup(allSharedArtUrls());
}
