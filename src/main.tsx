import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DesktopGate } from './DesktopGate';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <DesktopGate />
  </StrictMode>
);
