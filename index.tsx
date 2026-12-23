import React from 'react';
import ReactDOM from 'react-dom/client';
import { UpdateNotice, startUpdates } from './components/AppUpdates';
import App from './App';
import './index.css';

startUpdates();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
    <UpdateNotice />
  </React.StrictMode>
);
