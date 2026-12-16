const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { localBackend } = require('../electron/local-backend.cjs');
const { localRuntimePaths } = require('../electron/local-runtime.cjs');

async function main() {
  const root = path.resolve(__dirname, '../../.deployment-test', `native-${crypto.randomUUID()}`);
  const options = { spawnProcess: (...args) => {
    const process = require('node:child_process').spawn(...args);
    process.stderr.on('data', chunk => {
      for (const line of chunk.toString().split(/\r?\n/)) if (line.startsWith('Local operation failed:')) console.error(line);
    });
    return process;
  }, java: process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', 'java.exe') : 'java',
    jar: path.resolve(__dirname, '../../backend/target/manager-1.0.0-SNAPSHOT.jar'), directory: path.join(root, 'installation') };
  if (process.argv.includes('--bundled-runtime')) Object.assign(options, localRuntimePaths({ packaged: true,
    resourcesPath: process.argv.find(argument => argument.startsWith('--resources='))?.slice('--resources='.length) || path.resolve(__dirname, '../.native-runtime') }));
  await fs.mkdir(root, { recursive: true });
  const first = localBackend(options);
  let second;
  let restored;
  let stage = 'status';
  try {
    assert.deepEqual(await first.request('status'), { initialized: false, unlocked: false });
    await assert.rejects(first.request('workspace'));
    stage = 'onboard';
    const setup = await first.request('onboard', { club: 'Native Dojo', owner: 'Native Sensei', username: 'Sensei', password: 'a strong local owner password' });
    assert.equal(typeof setup.recoveryKey, 'string');
    assert.equal(setup.workspace.workspaceName, 'Native Dojo');
    assert.equal(setup.workspace.tenantId, undefined);
    const original = setup.workspace;
    stage = 'lock'; await first.request('lock');
    await assert.rejects(first.request('workspace'));
    await assert.rejects(first.request('login', { username: 'sensei', password: 'incorrect' }));
    assert.deepEqual(await first.request('status'), { initialized: true, unlocked: false });
    stage = 'restart'; await first.stop();
    second = localBackend(options);
    assert.deepEqual(await second.request('status'), { initialized: true, unlocked: false });
    assert.deepEqual(await second.request('login', { username: 'sensei', password: 'a strong local owner password' }), original);
    assert.equal(original.recoveryKeyPending, true);
    assert.equal(await second.request('recovery-key'), setup.recoveryKey);
    assert.deepEqual(await second.request('recovery-key-saved'), { saved: true });
    original.recoveryKeyPending = false;
    assert.deepEqual(await second.request('workspace'), original);
    await assert.rejects(second.request('onboard', { club: 'Other', owner: 'Other', username: 'other', password: 'a different owner password' }));
    stage = 'archive';
    const archive = path.join(root, 'club.kclocal');
    assert.deepEqual(await second.request('backup', { file: archive }), { created: true });
    restored = localBackend({ ...options, directory: path.join(root, 'restored') });
    await assert.rejects(restored.request('restore', { file: archive, recoveryKey: 'incorrect' }));
    assert.deepEqual(await restored.request('status'), { initialized: false, unlocked: false });
    assert.deepEqual(await restored.request('restore', { file: archive, recoveryKey: setup.recoveryKey }), { restored: true });
    assert.deepEqual(await restored.request('status'), { initialized: true, unlocked: false });
    assert.deepEqual(await restored.request('login', { username: 'sensei', password: 'a strong local owner password' }), original);
    await assert.rejects(restored.request('restore', { file: archive, recoveryKey: setup.recoveryKey }));
    console.log('PASS standalone onboarding, lock, restart, backup and restore with unchanged IDs; no Docker or network services.');
  } catch (error) { throw new Error(`${stage}: ${error.message}`); }
  finally { await first.stop(); if (second) await second.stop(); if (restored) await restored.stop(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
