import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ThemeProvider } from './theme';
import './styles/index.css';

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </React.StrictMode>
);

/**
 * Offline PWA: register the cache-first service worker for the browser (GitHub Pages) build only.
 * Skipped in dev, and in the Capacitor (Android) and Tauri (desktop) shells, which already bundle every file.
 */
const isNativeShell = (): boolean => {
  const w = window as unknown as { Capacitor?: unknown; __TAURI__?: unknown; __TAURI_INTERNALS__?: unknown };
  return !!(w.Capacitor || w.__TAURI__ || w.__TAURI_INTERNALS__);
};
if (import.meta.env.PROD && 'serviceWorker' in navigator && /^https?:$/.test(window.location.protocol) && !isNativeShell()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => {
      /* offline caching is optional: the app works normally without it */
    });
  });
}
