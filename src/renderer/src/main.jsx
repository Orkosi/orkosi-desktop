import { createRoot } from 'react-dom/client';
import '@fontsource-variable/onest';
import '@fontsource-variable/jetbrains-mono';
import '@xterm/xterm/css/xterm.css';
import './styles.css';
import App from './App.jsx';

document.documentElement.dataset.platform = window.desktop?.platform || 'web';

// an error of the interface is written to the log the app keeps on this computer (main/diagnostics.js); the app
// redacts the line and keeps at most sixty a minute, so this side only says what happened
const said = (err, kind) => {
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : 'An error without a message';
  const stack = err instanceof Error && typeof err.stack === 'string' ? err.stack : undefined;
  window.desktop?.invoke('diag:log', { level: 'error', message, stack, kind }).catch(() => {});
};
window.addEventListener('error', (event) => said(event.error || event.message, 'error'));
window.addEventListener('unhandledrejection', (event) => said(event.reason, 'rejection'));

createRoot(document.getElementById('root')).render(<App />);
