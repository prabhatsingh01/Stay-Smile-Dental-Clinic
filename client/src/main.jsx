import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { SettingsProvider } from './context/SettingsContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { ToastProvider } from './components/admin/ui.jsx';
import './index.css';

// Stop the mouse wheel from silently changing a focused number field (e.g. an amount) while scrolling.
document.addEventListener('wheel', () => document.activeElement?.type === 'number' && document.activeElement.blur(), { passive: true });

// The pre-rendered head tags (see index.html) are replaced by the ones React renders for each page.
document.querySelectorAll('[data-pre]').forEach((el) => el.remove());

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <SettingsProvider>
        <AuthProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </AuthProvider>
      </SettingsProvider>
    </BrowserRouter>
  </StrictMode>,
);
