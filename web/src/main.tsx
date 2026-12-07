import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, defaultColorMode, defaultTheme, prefersDarkNow } from './theme/theme';
import './theme/base.css';

const container = document.getElementById('root');
if (!container) throw new Error('No #root element to mount into');

// Before the first paint, so there is no flash of the wrong theme.
applyTheme(document.documentElement, defaultTheme, defaultColorMode, prefersDarkNow());

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
