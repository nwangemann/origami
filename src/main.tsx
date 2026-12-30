import '@fontsource/shippori-mincho/latin-400.css';
import { StrictMode } from 'react';
import { watchPresses } from './ui/pressed.ts';
import { createRoot } from 'react-dom/client';
import './design/fallback.css';
import './index.css';
import { Router } from 'wouter';
import { App } from './App.tsx';
import { tokenVars } from './design/cssVars.ts';
import { keepForOffline } from './offline/register.ts';
import { routerBase } from './routes.ts';
import { useTier } from './state/tier.ts';
import { keepTitleFade } from './ui/titleFade.ts';
import { keepWait } from './ui/waitSign.ts';

// A build has them in the page itself (scripts/page-shell.ts).
if (import.meta.env.DEV) {
  for (const [name, value] of Object.entries(tokenVars())) {
    document.documentElement.style.setProperty(name, value);
  }
}

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
keepTitleFade(root);
keepWait(root);
// The pressed look of every control, from the first touch.
watchPresses();
// The app is here: the page's own line for a script that never came is not needed.
document.getElementById('shell-failed')?.remove();

createRoot(root).render(
  <StrictMode>
    <Router base={routerBase(import.meta.env.BASE_URL)}>
      <App />
    </Router>
  </StrictMode>,
);

// Read at start-up, before any route rewrites the address: `?tier=` forces the quality tier.
useTier.getState();

// The site without a connection, for the visits after this one.
if (import.meta.env.PROD) void keepForOffline();
