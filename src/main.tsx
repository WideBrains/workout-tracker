import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { repo } from './db/repo';
import { fitInstalledApp } from './fitScreen';
import './styles/tokens.css';
import './styles/base.css';

fitInstalledApp();

async function start() {
  // Ask the browser not to evict our IndexedDB data (best effort; iOS grants it for Home Screen apps).
  void navigator.storage?.persist?.().catch(() => {});
  try {
    await repo.init();
  } catch (e) {
    document.getElementById('root')!.textContent = `Could not open the local database: ${String(e)}. Private Browsing may block storage.`;
    return;
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
void start();
