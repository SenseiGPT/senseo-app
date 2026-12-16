const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const { localBackend } = require('./local-backend.cjs');

function client(reply) {
  const child = new EventEmitter(); child.stdin = new PassThrough(); child.stdout = new PassThrough(); child.stderr = new PassThrough();
  child.kill = () => child.emit('close', 0);
  child.stdin.on('finish', () => child.emit('close', 0));
  child.stdin.on('data', bytes => {
    const request = JSON.parse(bytes.toString());
    queueMicrotask(() => child.stdout.write(JSON.stringify({id:request.id,...reply(request)})+'\n'));
  });
  return localBackend({java:'test-java',jar:'test.jar',directory:'test-data',spawnProcess:()=>child});
}
test('native authentication errors are specific and never expose backend diagnostics', async t => {
  let code = 'INVALID_CREDENTIALS';
  const backend = client(() => ({ok:false,code,error:'SELECT secret FROM private_table; password=do-not-show'}));
  t.after(() => backend.stop());
  await assert.rejects(backend.request('login'), /Невалидно потребителско име или парола/);
  code = 'INVALID_RECOVERY_KEY'; await assert.rejects(backend.request('password-reset'), /Ключът не е валиден/);
  code = 'PASSWORD_BACKUP_FAILED'; await assert.rejects(backend.request('password-change'), /Паролата не е променена/);
  code = 'LOCAL_DATA_ERROR'; await assert.rejects(backend.request('login'), /Локалните данни не се отвориха/);
  code = 'UNKNOWN'; await assert.rejects(backend.request('login'), error => !/secret|SELECT|password=/.test(error.message));
});
test('password operations use native RPC while legacy export stays outside the renderer allowlist', async t => {
  const seen = []; const backend = client(request => { seen.push(request.action); return {ok:true,result:{username:'sensei'}}; });
  t.after(() => backend.stop());
  assert.deepEqual(await backend.request('password-change',{currentPassword:'old test password',password:'new test password'}),{username:'sensei'});
  assert.deepEqual(await backend.request('password-reset',{recoveryKey:'test-only-key',password:'new test password'}),{username:'sensei'});
  await assert.rejects(backend.request('legacy-export'), /Unsupported/);
  assert.deepEqual(seen,['password-change','password-reset']);
});
