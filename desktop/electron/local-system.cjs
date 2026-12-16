const path = require('node:path');
const fs = require('node:fs/promises');
const { localBackend } = require('./local-backend.cjs');
const { localBackups } = require('./local-backups.cjs');
const { localRuntimePaths } = require('./local-runtime.cjs');
const { localUpdates } = require('./local-updates.cjs');

function registerLocalSystem({ app, ipcMain, BrowserWindow, dialog, assertSender }) {
  const backend = localBackend({
    ...localRuntimePaths({ packaged: app.isPackaged || process.argv.includes('--bundled-runtime'),
      resourcesPath: app.isPackaged ? process.resourcesPath : path.join(__dirname, '..', '.native-runtime'), javaHome: process.env.JAVA_HOME }),
    directory: path.join(app.getPath('userData'), 'installation'),
  });
  let maintenance = false;
  const assertReady = event => { assertSender(event); if (maintenance) throw new Error('Изчакай текущата операция с данните.'); };
  const updates = localUpdates({ getUpdater: () => require('electron-updater').autoUpdater, backend, packaged: app.isPackaged,
    onInstallFailure: () => { setImmediate(() => { for (const window of BrowserWindow.getAllWindows()) if (!window.isDestroyed()) window.webContents.reload(); }); },
    feedUrl: require('../package.json').localUpdateFeedUrl, version: app.isPackaged ? app.getVersion() : require('../package.json').version, backupDirectory: path.join(app.getPath('userData'), 'before-updates') });
  const updateTimer = setInterval(() => { void updates.check(); }, 6 * 60 * 60 * 1000);
  const initialCheck = setTimeout(() => { void updates.check(); }, 10000);
  updateTimer.unref(); initialCheck.unref();
  const automatic = localBackups({ backend, installation: path.join(app.getPath('userData'), 'installation'), stateFile: path.join(app.getPath('userData'), 'automatic-backups.json') });
  const backupTimer = setInterval(() => { if (!maintenance) void automatic.tick(); }, 60000);
  backupTimer.unref();
  let busy = false;
  const handle = (action, callback) => ipcMain.handle(`dojo:${action}`, async (event, input) => {
    assertReady(event);
    if (busy) throw new Error('Изчакай текущата операция.');
    busy = true;
    try { return await callback(BrowserWindow.fromWebContents(event.sender), input); }
    finally { busy = false; }
  });
  handle('status', async () => {
    const status = await backend.request('status');
    if (status.unlocked) await backend.request('lock');
    return { initialized: status.initialized };
  });
  handle('onboard', async (_, input) => {
    const result = await backend.request('onboard', input);
    return result.workspace;
  });
  handle('login', (_, input) => backend.request('login', input));
  handle('password-change', async (window, input) => {
    maintenance = true;
    try { return await backend.request('password-change', input); }
    catch (error) { if (!(await backend.request('status')).unlocked) window?.webContents.reload(); throw error; }
    finally { maintenance = false; }
  });
  handle('password-reset', async (window, input) => {
    const selection = await dialog.showOpenDialog(window, { title: 'Ключ за възстановяване на клуба', properties: ['openFile'], filters: [{name:'Ключ за възстановяване',extensions:['key']}] });
    if (selection.canceled) return false;
    const keyFile = await fs.open(selection.filePaths[0], 'r');
    let recoveryKey;
    try {
      const buffer = Buffer.alloc(129); const { bytesRead } = await keyFile.read(buffer);
      if (bytesRead >= 129) throw new Error('Избраният ключ е невалиден. Избери оригиналния .key файл.');
      recoveryKey = buffer.subarray(0,bytesRead).toString('utf8').trim();
    } finally { await keyFile.close(); }
    maintenance = true;
    try { return await backend.request('password-reset', { password: input?.password, recoveryKey }); }
    finally { maintenance = false; }
  });
  handle('lock', () => backend.request('lock'));
  ipcMain.handle('dojo:update-status', event => { assertSender(event); return updates.status(); });
  ipcMain.handle('dojo:update-check', event => { assertReady(event); return updates.check(); });
  ipcMain.handle('dojo:update-download', event => { assertReady(event); return updates.download(); });
  handle('update-install', async window => {
    maintenance = true;
    try { return await updates.install(); }
    finally { maintenance = false; if (updates.status().requiresLogin) window?.webContents.reload(); }
  });
  ipcMain.handle('dojo:backup-status', async event => { assertReady(event); await backend.request('workspace'); return automatic.status(); });
  handle('backup-folder', async window => {
    await backend.request('workspace');
    const selection = await dialog.showOpenDialog(window, { title: 'Папка за автоматични архиви', properties: ['openDirectory'] });
    return selection.canceled ? automatic.status() : automatic.configure(selection.filePaths[0]);
  });
  handle('backup-disable', async () => { await backend.request('workspace'); return automatic.configure(null); });
  ipcMain.handle('dojo:member-profile', (event, input) => {
    assertReady(event);
    // The local backend serializes requests, including concurrent roster and profile reads.
    return backend.request('member-profile', input);
  });
  ipcMain.handle('dojo:member-photo', (event, id) => {
    assertReady(event);
    return backend.request('member-photo', { id });
  });
  ipcMain.handle('dojo:payments', (event, input) => {
    assertReady(event);
    return backend.request('payments', input);
  });
  ipcMain.handle('dojo:training', (event, input) => {
    assertReady(event);
    return backend.request('training', input);
  });
  ipcMain.handle('dojo:tournaments', (event, input) => {
    assertReady(event);
    return backend.request('tournaments', input);
  });
  ipcMain.handle('dojo:exams', (event, input) => {
    assertReady(event);
    return backend.request('exams', input);
  });
  ipcMain.handle('dojo:camps', (event, input) => {
    assertReady(event);
    return backend.request('camps', input);
  });
  ipcMain.handle('dojo:documents', (event, input) => {
    assertReady(event);
    if (!['list', 'upload', 'archive'].includes(input?.operation)) throw new Error('Невалидна операция с документ.');
    return backend.request('documents', input);
  });
  handle('document-download', async (window, input) => {
    await backend.request('workspace');
    if (typeof input?.fileName !== 'string') throw new Error('Невалиден документ.');
    const selection = await dialog.showSaveDialog(window, { title: 'Запази документа', defaultPath: path.basename(input.fileName) });
    if (selection.canceled) return false;
    await backend.request('documents', { operation: 'download', id: input.id, destination: selection.filePath });
    return true;
  });
  ipcMain.handle('dojo:member-photo-save', (event, input) => {
    assertReady(event);
    if (typeof input?.file !== 'string' || !path.isAbsolute(input.file)) throw new Error('Избери снимка от лаптопа.');
    return backend.request('member-photo-save', input);
  });
  handle('save-key', async window => {
    const recoveryKey = await backend.request('recovery-key');
    const selection = await dialog.showSaveDialog(window, {
      title: 'Запази ключа за възстановяване', defaultPath: 'Dojo-recovery.key',
      filters: [{ name: 'Ключ за възстановяване', extensions: ['key'] }],
    });
    if (selection.canceled) return false;
    await fs.writeFile(selection.filePath, recoveryKey + '\n', { flag: 'wx', mode: 0o600 });
    await backend.request('recovery-key-saved');
    return true;
  });
  handle('backup', async window => {
    await backend.request('workspace');
    const date = new Date().toISOString().slice(0, 10);
    const selection = await dialog.showSaveDialog(window, {
      title: 'Създай архив', defaultPath: `Dojo-${date}.kclocal`,
      filters: [{ name: 'Dojo архив', extensions: ['kclocal'] }],
    });
    if (selection.canceled) return false;
    await backend.request('backup', { file: selection.filePath });
    return true;
  });
  handle('restore', async window => {
    const archive = await dialog.showOpenDialog(window, {
      title: 'Избери архив', properties: ['openFile'], filters: [{ name: 'Dojo архив', extensions: ['kclocal'] }],
    });
    if (archive.canceled) return false;
    const key = await dialog.showOpenDialog(window, {
      title: 'Избери ключ за възстановяване', properties: ['openFile'], filters: [{ name: 'Ключ', extensions: ['key'] }],
    });
    if (key.canceled) return false;
    const handle = await fs.open(key.filePaths[0], 'r');
    let value;
    try {
      const buffer = Buffer.alloc(129);
      const { bytesRead } = await handle.read(buffer);
      if (bytesRead >= 129) throw new Error('Избраният ключ е невалиден.');
      value = buffer.subarray(0, bytesRead).toString('utf8').trim();
    } finally { await handle.close(); }
    await backend.request('restore', { file: archive.filePaths[0], recoveryKey: value });
    return true;
  });
  app.on('will-quit', () => { clearInterval(backupTimer); clearInterval(updateTimer); clearTimeout(initialCheck); void backend.stop(); });
}

module.exports = { registerLocalSystem };
