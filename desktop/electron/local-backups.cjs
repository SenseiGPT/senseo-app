const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

function localBackups({ installation, stateFile, backend, now = Date.now }) {
  let state = { folder: null, lastSuccess: null, lastAttempt: null, error: null };
  let running = false;
  const outsideInstallation = folder => {
    if (typeof folder !== 'string' || !path.isAbsolute(folder)) return false;
    const relative = path.relative(installation, folder);
    return path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep);
  };
  const loaded = (async () => {
    try {
      const source = await fs.readFile(stateFile, 'utf8');
      if (source.length > 16384) throw new Error('Invalid settings');
      const saved = JSON.parse(source);
      if (saved.folder !== null && !outsideInstallation(saved.folder)) throw new Error('Invalid folder');
      for (const field of ['lastSuccess', 'lastAttempt']) if (saved[field] !== null && !Number.isFinite(Date.parse(saved[field]))) throw new Error('Invalid date');
      state = { folder: saved.folder, lastSuccess: saved.lastSuccess, lastAttempt: saved.lastAttempt, error: typeof saved.error === 'string' ? saved.error.slice(0, 400) : null };
    } catch (error) {
      if (error.code !== 'ENOENT') state.error = 'Настройките за архивиране не се прочетоха. Избери папката отново.';
    }
  })();
  const persist = async () => {
    await fs.mkdir(path.dirname(stateFile), { recursive: true });
    const temporary = stateFile + '.' + randomUUID() + '.partial';
    try {
      await fs.writeFile(temporary, JSON.stringify(state), { flag: 'wx' });
      await fs.rename(temporary, stateFile);
    } finally { await fs.rm(temporary, { force: true }); }
  };
  const status = async () => { await loaded; return { ...state, running }; };
  const tick = async (force = false) => {
    await loaded;
    if (running || !state.folder) return false;
    const time = now(), success = Date.parse(state.lastSuccess), attempt = Date.parse(state.lastAttempt);
    if (!force && Number.isFinite(success) && time >= success && time - success < DAY) return false;
    if (!force && Number.isFinite(attempt) && attempt > (Number.isFinite(success) ? success : 0) && time >= attempt && time - attempt < HOUR) return false;
    running = true;
    let completed = false;
    try {
      const unlocked = await backend.request('status');
      if (!unlocked.unlocked) return false;
      state.lastAttempt = new Date(time).toISOString(); state.error = null;
      await persist();
      const folder = await fs.realpath(state.folder);
      const data = await fs.realpath(installation);
      const relative = path.relative(data, folder);
      if (!(path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep))) throw new Error('Invalid backup destination');
      const name = 'Dojo-' + new Date(time).toISOString().replace(/[:.]/g, '-') + '-' + randomUUID().slice(0, 8) + '.kclocal';
      await backend.request('backup', { file: path.join(folder, name) });
      state.lastSuccess = new Date(now()).toISOString();
      completed = true;
    } catch {
      state.error = 'Автоматичният архив не се създаде. Провери дали избраната папка е достъпна и има свободно място.';
      try {
        if (!(await backend.request('status')).unlocked) { state.error = null; state.lastAttempt = null; }
      } catch { /* Retain the failure if the backend cannot report its state. */ }
    } finally {
      try { await persist(); }
      catch { state.error = 'Настройките за архивиране не се записаха. Избери папката отново.'; }
      running = false;
    }
    return completed && state.error === null;
  };
  return {
    status, tick,
    async configure(folder) {
      await loaded;
      if (running) throw new Error('Изчакай текущия архив.');
      if (folder !== null && !outsideInstallation(folder)) throw new Error('Избери папка извън данните на приложението.');
      if (folder !== null) {
        const directory = await fs.stat(folder);
        if (!directory.isDirectory()) throw new Error('Избери папка за архивите.');
      }
      state = { folder, lastSuccess: folder === state.folder ? state.lastSuccess : null, lastAttempt: null, error: null };
      await persist();
      if (folder) await tick(true);
      return status();
    },
  };
}
module.exports = { localBackups };
