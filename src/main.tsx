import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Keep Service Worker enabled so live auto-updates also work offline after loading
registerSW({ immediate: true });

if (Capacitor.isNativePlatform()) {
  StatusBar.setBackgroundColor({ color: '#0A0A0A' }).catch(() => {});
  StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
  CapacitorApp.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
    } else {
      CapacitorApp.exitApp();
    }
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
