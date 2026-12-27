import { ButtonTooltips } from './components/ui/PortalTooltip';
import { startDisplayPreferences } from './utils/preferences/viewDisplay';
import { MotionConfig } from 'framer-motion';
import { startPreferences } from './utils/preferences/store';
import { useReducedMotion } from './utils/preferences/motion';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { UpdateNotice, startUpdates } from './components/AppUpdates';
import App from './App';
import './index.css';

startUpdates();
const stopPreferences = startPreferences();
const stopDisplay = startDisplayPreferences();
if (import.meta.hot) import.meta.hot.dispose(() => { stopPreferences(); stopDisplay(); });

function Shell() {
  const reduce = useReducedMotion();
  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'never'}>
      <App />
      <UpdateNotice />
    </MotionConfig>
  );
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <Shell />
    <ButtonTooltips />
  </React.StrictMode>
);
