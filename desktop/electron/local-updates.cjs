const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function nativeFeed(value) {
  if (!value) return null;
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Use an HTTPS update feed without embedded credentials.');
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}
function localUpdates({ getUpdater, feedUrl, packaged, version, backend, backupDirectory, onInstallFailure = () => {} }) {
  const feed = nativeFeed(feedUrl);
  let state = { phase: feed && packaged ? 'idle' : 'unconfigured', currentVersion: version,
    message: feed && packaged ? 'Не е проверявано за обновяване.' : 'Обновяванията са достъпни в инсталираното приложение с публикувана версия.' };
  let updater;
  const set = (phase, message, extra = {}) => { state = { phase, currentVersion: version, message, ...extra }; return state; };
  const initialize = () => {
    if (updater) return updater;
    updater = getUpdater(); updater.autoDownload = false; updater.autoInstallOnAppQuit = false; updater.allowPrerelease = false;
    updater.setFeedURL({ provider: 'generic', url: feed });
    updater.on('checking-for-update', () => set('checking', 'Проверка за обновяване…'));
    updater.on('update-available', info => set('available', 'Налична е нова версия: ' + info.version + '.', { version: info.version }));
    updater.on('update-not-available', () => set('current', 'Използваш последната версия.'));
    updater.on('download-progress', info => { const percent = Math.max(0, Math.min(100, Math.round(Number(info.percent) || 0))); set('downloading', 'Изтегляне: ' + percent + '%', { percent }); });
    updater.on('update-downloaded', info => set('downloaded', 'Новата версия е готова за инсталиране.', { version: info.version }));
    updater.on('error', () => {
      if (state.phase === 'installing') {
        set('downloaded', 'Инсталаторът не стартира. Архивът е запазен; влез отново и опитай пак.', { version: state.version, requiresLogin: true });
        onInstallFailure();
      } else set('error', 'Обновяването не се зареди. Провери интернет връзката и опитай отново.');
    });
    return updater;
  };
  return {
    status: () => ({ ...state }),
    async check() {
      if (!packaged || !feed || ['checking','downloading','downloaded','backing-up','installing'].includes(state.phase)) return state;
      try { set('checking', 'Проверка за обновяване…'); await initialize().checkForUpdates(); }
      catch (error) {
        if (['ERR_UPDATER_CHANNEL_FILE_NOT_FOUND','ERR_UPDATER_LATEST_VERSION_NOT_FOUND'].includes(error.code)) set('unpublished', 'Все още няма публикувана версия за автоматично обновяване.');
        else set('error', 'Не успяхме да проверим за нова версия. Опитай отново по-късно.');
      }
      return state;
    },
    async download() {
      if (state.phase !== 'available') throw new Error('Първо провери за нова версия.');
      set('downloading', 'Подготовка на изтеглянето…', { percent: 0 });
      try { await updater.downloadUpdate(); return state; }
      catch { set('error', 'Новата версия не се изтегли. Опитай отново.'); throw new Error(state.message); }
    },
    async install() {
      if (state.phase !== 'downloaded') throw new Error('Първо изтегли новата версия.');
      const release = state.version; let stopped = false;
      set('backing-up', 'Създаване на архив преди обновяването…', { version: release });
      try {
        await backend.request('workspace');
        await fs.mkdir(backupDirectory, { recursive: true });
        const file = path.join(backupDirectory, 'Dojo-before-update-' + randomUUID() + '.kclocal');
        await backend.request('backup', { file });
        if ((await fs.stat(file)).size < 32) throw new Error('Archive was not written');
        await backend.stop(); stopped = true;
        set('installing', 'Инсталиране на новата версия…', { version: release });
        updater.quitAndInstall(false, true);
        if (state.requiresLogin) throw new Error(state.message);
        return state;
      } catch {
        set('downloaded', stopped ? 'Инсталаторът не стартира. Архивът е запазен; влез отново и опитай пак.' : 'Обновяването е спряно, защото архивът не завърши. Провери свободното място и опитай отново.', { version: release, requiresLogin: stopped });
        throw new Error(state.message);
      }
    },
  };
}
module.exports = { localUpdates, nativeFeed };
