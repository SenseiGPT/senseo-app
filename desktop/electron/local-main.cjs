const { app, BrowserWindow, ipcMain, dialog, protocol, net } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { APP_URL, bundlePath } = require('./renderer.cjs');
const { registerLocalSystem } = require('./local-system.cjs');

const userDataOverride = process.argv.find(argument => argument.startsWith('--user-data-dir='))?.slice('--user-data-dir='.length);
if (userDataOverride) {
  if (!path.isAbsolute(userDataOverride)) throw new Error('Data directory must be absolute.');
  app.setPath('userData', userDataOverride);
}

protocol.registerSchemesAsPrivileged([{ scheme: 'karate-app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

function assertSender(event) {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== APP_URL) throw new Error('Невалидна локална заявка.');
}
function createWindow() {
  const window = new BrowserWindow({ width: 1480, height: 960, minWidth: 375, minHeight: 600, show: !process.argv.includes('--hidden'), backgroundColor: '#171819', autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'local-preload.cjs'), contextIsolation: true, nodeIntegration: false } });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => { if (url !== APP_URL) event.preventDefault(); });
  window.loadURL(APP_URL);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const window = BrowserWindow.getAllWindows()[0]; if (window) { if (window.isMinimized()) window.restore(); window.focus(); } });
  app.whenReady().then(() => {
    protocol.handle('karate-app', request => {
      try { return net.fetch(pathToFileURL(bundlePath(request.url, path.join(__dirname, '..', 'dist'))).href); }
      catch { return new Response('Not found', { status: 404 }); }
    });
    registerLocalSystem({ app, ipcMain, BrowserWindow, dialog, assertSender });
    createWindow();
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
  }).catch(error => { dialog.showErrorBox('Приложението не може да стартира', error.message); app.exit(1); });
  app.on('window-all-closed', () => app.quit());
}
