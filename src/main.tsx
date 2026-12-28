import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

// Recover once automatically if a newly deployed version replaced old hashed JS/CSS chunks
const PRELOAD_RETRY_KEY = 'ablb_preload_retry_once';
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    try {
      if (!sessionStorage.getItem(PRELOAD_RETRY_KEY)) {
        sessionStorage.setItem(PRELOAD_RETRY_KEY, '1');
        window.location.reload();
      }
    } catch {
      window.location.reload();
    }
  });
}

// Register PWA Service Worker with clean update checking on resume
if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        try {
          sessionStorage.removeItem(PRELOAD_RETRY_KEY);
        } catch {
          // Ignore storage restrictions
        }
        // Proactively check for fresh deployments whenever app returns to foreground
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        // Non-fatal if browser restricts SW
      });
  });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
