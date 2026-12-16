const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const assert = require('node:assert/strict');

async function main() {
  const packaged = path.resolve(__dirname, '../release/standalone-preview/win-unpacked');
  const root = path.resolve(__dirname, '../../.deployment-test', 'packaged-' + randomUUID());
  const data = path.join(root, 'user-data'); await fs.mkdir(data, { recursive: true });
  const local = path.join(packaged, 'resources/local');
  const manifest = JSON.parse((await fs.readFile(path.join(local, 'runtime-manifest.json'), 'utf8')).replace(/^\uFEFF/, ''));
  assert.equal(createHash('sha256').update(await fs.readFile(path.join(local, 'manager.jar'))).digest('hex').toUpperCase(), manifest.backendSha256);
  assert.ok((await fs.stat(path.join(local, 'java/bin/java.exe'))).isFile());
  const executable = path.join(packaged, require('../electron-builder.local.cjs').productName + '.exe');
  await fs.access(executable);
  const child = spawn(executable, ['--hidden', '--user-data-dir=' + data, '--remote-debugging-address=127.0.0.1', '--remote-debugging-port=0'], {
    windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, JAVA_HOME: 'Z:\\missing-java' },
  });
  let diagnostics = '', socket;
  child.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk.toString()).slice(-16384); });
  let exit;
  child.on('error', () => { exit = 'launch failed'; });
  child.on('exit', code => { exit = code; });
  try {
    let port;
    for (let attempt = 0; attempt < 150; attempt++) {
      if (exit !== undefined) throw new Error('Packaged app exited before initialization: ' + exit);
      const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(diagnostics);
      if (match) { port = Number(match[1]); break; }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(port, 'Packaged app did not expose its temporary test debugger');
    let page;
    for (let attempt = 0; attempt < 100; attempt++) {
      const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
      page = pages.find(item => item.type === 'page' && item.url === 'karate-app://desktop/index.html');
      if (page) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(page, 'Packaged renderer did not load');
    const endpoint = new URL(page.webSocketDebuggerUrl); assert.equal(endpoint.hostname, '127.0.0.1');
    socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
    let sequence = 0; const pending = new Map();
    socket.addEventListener('message', event => { const reply = JSON.parse(event.data); const job = pending.get(reply.id); if (job) { pending.delete(reply.id); clearTimeout(job.timer); reply.error ? job.reject(new Error(reply.error.message)) : job.resolve(reply.result); } });
    const evaluate = expression => new Promise((resolve, reject) => {
      const id = ++sequence;
      const timer = setTimeout(() => { pending.delete(id); reject(new Error('Packaged app operation timed out')); }, 30000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
    }).then(reply => { if (reply.exceptionDetails) throw new Error('Packaged renderer operation failed: ' + (reply.exceptionDetails.exception?.description || reply.exceptionDetails.text).split('\n')[0]); return reply.result.value; });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await evaluate("!!window.localDojo && document.body?.textContent.includes('Създай клуб')")) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.equal(await evaluate('window.desktopApp === undefined'), true);
    assert.deepEqual(await evaluate('window.localDojo.status()'), { initialized: false });
    const updateStatus = await evaluate('window.localDojo.updateStatus()');
    assert.ok(['idle','checking','unpublished','current','available','error'].includes(updateStatus.phase));
    assert.equal(updateStatus.currentVersion, process.env.DOJO_APP_VERSION || require('../package.json').version);
    for (let attempt=0;attempt<50;attempt++) {
      if (await evaluate("!!document.querySelector('.app-version')")) break;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.equal(await evaluate("document.querySelector('.app-version')?.textContent"),'v'+updateStatus.currentVersion);
    if (process.argv.includes('--check-update-feed')) {
      const release = await evaluate('window.localDojo.checkUpdate()');
      assert.ok(['unpublished','current','available'].includes(release.phase), 'Real update feed check failed: ' + release.message);
      console.log('PASS packaged electron-updater: HTTPS release feed (' + release.phase + ').');
    }
    const result = await evaluate(`(async () => {
      let stage = 'owner setup';
      try {
      const profile = { username: 'packageowner', password: 'a packaged test password' };
      const setup = await window.localDojo.onboard({ ...profile, club: 'Packaged Dojo', owner: 'Package Owner' });
      if ('recoveryKey' in setup) throw new Error('Key exposed to renderer');
      stage = 'member persistence';
      const member = await window.localDojo.memberProfile({ operation: 'save', firstName: 'Package', lastName: 'Member', dateOfBirth: '1990-01-01' });
      stage = 'relogin'; await window.localDojo.lock(); await window.localDojo.login(profile);
      stage = 'password change';
      await window.localDojo.changePassword({currentPassword:profile.password,password:'a changed packaged password'});
      stage = 'login after password change'; await window.localDojo.login({...profile,password:'a changed packaged password'});
      const saved = await window.localDojo.memberProfile({ operation: 'get', id: member.id });
      return { club: setup.workspaceName, memberId: member.id, restoredId: saved.id, name: saved.firstName };
      } catch (failure) { throw new Error(stage + ': ' + failure.message); }
    })()`);
    assert.equal(result.club, 'Packaged Dojo'); assert.equal(result.memberId, result.restoredId); assert.equal(result.name, 'Package');
    assert.ok((await fs.stat(path.join(data, 'installation/keys.vault'))).isFile());
    console.log('PASS actual packaged EXE: isolated first run, bundled Java/backend, local owner, encrypted member data, password change and relogin; no system Java.');
  } finally { if (socket) socket.close(); child.kill(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
