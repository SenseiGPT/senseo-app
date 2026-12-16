const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { localBackups } = require('./local-backups.cjs');
const DAY = 24 * 60 * 60 * 1000;

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dojo-backups-'));
  t.after(async () => {
    const resolved = path.resolve(root);
    assert.equal(path.dirname(resolved), path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('dojo-backups-'));
    await fs.rm(resolved, { recursive: true, force: true });
  });
  const installation = path.join(root, 'installation'), folder = path.join(root, 'archives');
  await fs.mkdir(installation); await fs.mkdir(folder);
  let time = Date.parse('2026-12-13T10:00:00Z'), unlocked = true, fail = false, writes = 0;
  const backend = { request: async (action, input) => {
    if (action === 'status') return { unlocked };
    assert.equal(action, 'backup');
    if (fail) throw new Error('disk full');
    await fs.writeFile(input.file, 'encrypted archive fixture', { flag: 'wx' }); writes++;
  } };
  const options = { installation, stateFile: path.join(root, 'automatic.json'), backend, now: () => time };
  return { folder, installation, options, engine: localBackups(options), writes: () => writes,
    advance: milliseconds => { time += milliseconds; }, unlock: value => { unlocked = value; }, fail: value => { fail = value; } };
}

test('daily archives persist their schedule across restart and wait for an unlocked profile', async t => {
  const f = await fixture(t);
  assert.equal((await f.engine.status()).folder, null);
  assert.equal(await f.engine.tick(), false);
  const configured = await f.engine.configure(f.folder);
  assert.equal(configured.error, null); assert.ok(configured.lastSuccess); assert.equal(f.writes(), 1);
  assert.equal(await f.engine.tick(), false);
  const restarted = localBackups(f.options);
  assert.equal(await restarted.tick(), false); assert.equal(f.writes(), 1);
  f.advance(DAY); f.unlock(false);
  assert.equal(await restarted.tick(), false); assert.equal(f.writes(), 1);
  f.unlock(true); assert.equal(await restarted.tick(), true); assert.equal(f.writes(), 2);
  assert.equal((await fs.readdir(f.folder)).filter(file => file.endsWith('.kclocal')).length, 2);
  await restarted.configure(null); f.advance(DAY);
  assert.equal(await restarted.tick(), false); assert.equal(f.writes(), 2);
});

test('backup failure retains the last success, reports the error and retries after one hour', async t => {
  const f = await fixture(t); await f.engine.configure(f.folder);
  const previous = (await f.engine.status()).lastSuccess;
  f.advance(DAY); f.fail(true);
  assert.equal(await f.engine.tick(), false);
  assert.equal((await f.engine.status()).lastSuccess, previous); assert.ok((await f.engine.status()).error);
  f.fail(false); f.advance(60 * 1000);
  assert.equal(await f.engine.tick(), false); assert.equal(f.writes(), 1);
  f.advance(60 * 60 * 1000); assert.equal(await f.engine.tick(), true);
  assert.equal((await f.engine.status()).error, null); assert.equal(f.writes(), 2);
});

test('data directories and non-directories cannot become backup destinations', async t => {
  const f = await fixture(t);
  await assert.rejects(f.engine.configure(f.installation));
  const child = path.join(f.installation, 'backups'); await fs.mkdir(child);
  await assert.rejects(f.engine.configure(child));
  const file = path.join(f.folder, 'file'); await fs.writeFile(file, 'data');
  await assert.rejects(f.engine.configure(file));
  assert.equal((await f.engine.status()).folder, null); assert.equal(f.writes(), 0);
});

test('overlapping ticks create one archive and prevent folder changes during a backup', async t => {
  const f = await fixture(t); let release;
  const pending = new Promise(resolve => { release = resolve; });
  const original = f.options.backend.request;
  f.options.backend.request = async (action, input) => { if (action === 'backup') await pending; return original(action, input); };
  const configuring = f.engine.configure(f.folder);
  for (let attempt = 0; attempt < 100 && !(await f.engine.status()).running; attempt++) await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal((await f.engine.status()).running, true);
  assert.equal(await f.engine.tick(), false);
  await assert.rejects(f.engine.configure(null));
  release(); await configuring; assert.equal(f.writes(), 1);
});

test('locking between the status check and backup defers the archive without a folder error', async t => {
  const f = await fixture(t); const original = f.options.backend.request; let lockDuringBackup = true;
  f.options.backend.request = async (action, input) => {
    if (action === 'backup' && lockDuringBackup) { f.unlock(false); throw new Error('Locked'); }
    return original(action, input);
  };
  const status = await f.engine.configure(f.folder);
  assert.equal(status.error, null); assert.equal(status.lastSuccess, null); assert.equal(f.writes(), 0);
  lockDuringBackup = false; f.unlock(true);
  assert.equal(await f.engine.tick(), true); assert.equal(f.writes(), 1);
});
