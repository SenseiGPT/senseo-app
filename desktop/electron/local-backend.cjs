const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { randomUUID } = require('node:crypto');

// Dedicated inherited pipes carry credentials; no command-line password or TCP listener.
function localBackend({ java, jar, directory, spawnProcess = spawn }) {
  let child = null;
  const pending = new Map();
  function failAll(message) {
    for (const job of pending.values()) { clearTimeout(job.timer); job.reject(new Error(message)); }
    pending.clear();
  }
  function start() {
    if (child) return;
    const process = spawnProcess(java, ['-jar', jar, directory], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    child = process;
    // Discard library diagnostics, which may contain absolute data paths.
    process.stderr.resume();
    const lines = createInterface({ input: process.stdout });
    lines.on('line', line => {
      try {
        if (line.length > 24 * 1024 * 1024) throw new Error('Invalid local response');
        const reply = JSON.parse(line), job = pending.get(reply.id);
        if (!job) return;
        if (line.length > job.responseLimit) throw new Error('Invalid local response');
        pending.delete(reply.id); clearTimeout(job.timer);
        if (reply.ok) job.resolve(reply.result);
        else {
          const messages = {
            INVALID_CREDENTIALS: 'Невалидно потребителско име или парола. Провери профила или използвай „Забравена парола“.',
            INVALID_NEW_PASSWORD: 'Използвай парола с поне 12 знака. Ако е твърде дълга, съкрати я.',
            INVALID_RECOVERY_KEY: 'Ключът не е валиден за този клуб. Избери неговия оригинален .key файл.',
            PASSWORD_BACKUP_FAILED: 'Архивът преди промяната не успя. Провери свободното място и опитай отново. Паролата не е променена.',
            LOCAL_DATA_ERROR: 'Локалните данни не се отвориха. Затвори приложението и опитай отново. Ако проблемът остане, запази данните и потърси помощ.',
          };
          job.reject(new Error(messages[reply.code] || 'Операцията не завърши. Провери въведените данни и опитай отново.'));
        }
      } catch { failAll('Локалният сървър върна невалиден отговор.'); process.kill(); }
    });
    process.on('error', () => { if (child === process) child = null; failAll('Локалният сървър не може да стартира.'); });
    process.on('close', () => { if (child === process) child = null; failAll('Локалният сървър е спрян. Влезте отново.'); lines.close(); });
    process.stdin.on('error', () => { failAll('Връзката с локалния сървър е прекъсната.'); process.kill(); });
  }
  return {
    request(action, input = {}) {
      if (!['status', 'onboard', 'login', 'password-change', 'password-reset', 'workspace', 'lock', 'backup', 'restore', 'member-profile', 'member-photo', 'member-photo-save', 'payments', 'documents', 'training', 'tournaments', 'exams', 'camps', 'recovery-key', 'recovery-key-saved'].includes(action)) return Promise.reject(new Error('Unsupported local action'));
      if (pending.size >= 16) return Promise.reject(new Error('Изчакайте текущата операция.'));
      const id = randomUUID(), message = JSON.stringify({ id, action, input }) + '\n';
      if (Buffer.byteLength(message) > 65536) return Promise.reject(new Error('Заявката е прекалено голяма.'));
      start();
      return new Promise((resolve, reject) => {
        const timeout = ['backup', 'restore', 'documents', 'password-change', 'password-reset'].includes(action) ? 30 * 60 * 1000 : 60000;
        const timer = setTimeout(() => { pending.delete(id); reject(new Error('Локалната операция се забави.')); }, timeout);
        const responseLimit = action === 'tournaments' && input.operation === 'photo-content' ? 24 * 1024 * 1024 : 1024 * 1024;
        pending.set(id, { resolve, reject, timer, responseLimit });
        child.stdin.write(message);
      });
    },
    stop() {
      if (!child) return Promise.resolve();
      const current = child;
      return new Promise(resolve => {
        const timer = setTimeout(() => current.kill(), 5000);
        current.once('close', () => { clearTimeout(timer); resolve(); });
        current.stdin.end();
      });
    },
  };
}
module.exports = { localBackend };
