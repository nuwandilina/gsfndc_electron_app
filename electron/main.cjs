const { app, BrowserWindow, dialog } = require('electron');
const { resolveAppUrl, isAppNavigation } = require('./navigation.cjs');
const config = require('./app-config.json');

let mainWindow;
let applicationUrl;
let showingLoadError = false;

function reportLoadError(window, detail) {
  console.error('Application page failed to load:', detail);
  if (showingLoadError || window.isDestroyed()) return;
  showingLoadError = true;
  dialog.showMessageBox(window, {
    type: 'error',
    title: 'Unable to connect',
    message: 'The warehouse application could not be loaded.',
    detail: 'Check your connection and the configured application URL.\n\n' + detail,
    buttons: ['Retry', 'Close'],
    defaultId: 0,
    cancelId: 1
  }).then(({ response }) => {
    showingLoadError = false;
    if (window.isDestroyed()) return;
    if (response === 0) loadApplication(window);
    else window.close();
  }).catch(error => {
    console.error('Unable to display connection error:', error);
    app.quit();
  });
}

function loadApplication(window) {
  window.loadURL(applicationUrl).catch(error => reportLoadError(window, error.message));
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    title: 'GSF NDC Warehouse Operations',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true
    }
  });
  mainWindow = window;
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  for (const event of ['will-navigate', 'will-redirect']) {
    window.webContents.on(event, (navigation, target) => {
      if (!isAppNavigation(target, applicationUrl)) navigation.preventDefault();
    });
  }
  window.webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
    if (isMainFrame && code !== -3) reportLoadError(window, description);
  });
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.on('closed', () => { mainWindow = null; });
  loadApplication(window);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(() => {
    applicationUrl = resolveAppUrl({
      applicationUrl: process.env.WMS_APP_URL || config.applicationUrl,
      development: !app.isPackaged && process.argv.includes('--dev')
    });
    createWindow();
    app.on('activate', () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  }).catch(error => {
    console.error('Desktop startup failed:', error);
    dialog.showErrorBox('Desktop startup failed', error.message);
    app.quit();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
