import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/bootstrap.min.css';
import './styles/app.css';
import App from './App.jsx';
import { S, useStore, render, rpc, readToken, clearToken, setUnauthorizedHandler, busyDone, resumeApiConnection } from './lib/runtime.js';
import { reload } from './actions.js';
import { isManagerAccount } from './lib/util.js';

function Root() {
  useStore();
  return <App />;
}

setUnauthorizedHandler(() => { S.account = null; S.token = null; clearToken(); });

async function startApp() {
  try {
    const token = readToken();
    if (token) {
      const account = await rpc('svcAccountForToken', token);
      if (account) {
        S.account = account;
        S.token = token;
        S.dash = isManagerAccount(account) ? 'productivity' : 'employees';
        await reload();
      }
      else clearToken();
    }
  } catch (restoreError) { clearToken(); S.account = null; S.token = null; }
  S.booted = true;
  render();
  busyDone();
}

createRoot(document.getElementById('root')).render(<Root />);
window.addEventListener('focus', resumeApiConnection);
window.addEventListener('online', resumeApiConnection);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') resumeApiConnection();
});
startApp();
