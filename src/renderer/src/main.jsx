import { createRoot } from 'react-dom/client';
import '@fontsource-variable/onest';
import '@fontsource-variable/jetbrains-mono';
import '@xterm/xterm/css/xterm.css';
import './styles.css';
import App from './App.jsx';

document.documentElement.dataset.platform = window.desktop?.platform || 'web';
createRoot(document.getElementById('root')).render(<App />);
