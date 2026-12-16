const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {EventEmitter}=require('node:events');
const {localUpdates,nativeFeed}=require('./local-updates.cjs');

async function setup(t){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'dojo-updates-'));
  t.after(async()=>{assert.equal(path.dirname(path.resolve(root)),path.resolve(os.tmpdir()));assert.ok(path.basename(root).startsWith('dojo-updates-'));await fs.rm(root,{recursive:true,force:true});});
  const calls=[];const updater=new EventEmitter();
  updater.setFeedURL=options=>calls.push(['feed',options]);
  updater.checkForUpdates=async()=>{updater.emit('checking-for-update');updater.emit('update-available',{version:'2.0.0'});};
  updater.downloadUpdate=async()=>{updater.emit('download-progress',{percent:45.2});updater.emit('update-downloaded',{version:'2.0.0'});};
  updater.quitAndInstall=(...args)=>calls.push(['install',...args]);
  const backend={request:async(action,input)=>{calls.push([action]);if(action==='backup')await fs.writeFile(input.file,Buffer.alloc(64,7),{flag:'wx'});},stop:async()=>calls.push(['stop'])};
  const options={getUpdater:()=>updater,feedUrl:'https://example.test/releases/',packaged:true,version:'2.0.0-preview.3',backend,backupDirectory:path.join(root,'backups')};
  return{root,calls,updater,backend,options,engine:localUpdates(options)};
}
test('native updater requires HTTPS feeds and never embeds credentials',()=>{
  assert.equal(nativeFeed('https://github.com/SenseiGPT/senseo-app/releases/latest/download'),'https://github.com/SenseiGPT/senseo-app/releases/latest/download/');
  for(const url of ['http://example.test','https://user:secret@example.test','https://example.test/?token=private','https://example.test/#secret'])assert.throws(()=>nativeFeed(url));
});
test('unconfigured or development builds do not contact an update service',async t=>{
  const f=await setup(t);const engine=localUpdates({...f.options,packaged:false,getUpdater:()=>{throw new Error('Must not load updater');}});
  assert.equal((await engine.check()).phase,'unconfigured');assert.equal(f.calls.length,0);
});
test('unified update installs only after a completed backup and backend shutdown',async t=>{
  const f=await setup(t);assert.equal((await f.engine.check()).phase,'available');
  assert.equal(f.updater.autoDownload,false);assert.equal(f.updater.autoInstallOnAppQuit,false);
  await assert.rejects(f.engine.install());await f.engine.download();assert.equal(f.engine.status().phase,'downloaded');
  await f.engine.install();
  const actions=f.calls.map(row=>row[0]);assert.ok(actions.indexOf('backup')<actions.indexOf('stop'));assert.ok(actions.indexOf('stop')<actions.indexOf('install'));
  assert.equal((await fs.readdir(f.options.backupDirectory)).length,1);assert.deepEqual(f.calls.find(row=>row[0]==='install'),['install',false,true]);
});
test('failed or missing backup prevents installer launch and preserves the running backend',async t=>{
  const f=await setup(t);await f.engine.check();await f.engine.download();
  f.backend.request=async action=>{if(action==='backup')throw new Error('No space');};
  await assert.rejects(f.engine.install());assert.equal(f.engine.status().phase,'downloaded');assert.ok(!f.calls.some(row=>['stop','install'].includes(row[0])));
  f.backend.request=async()=>{};await assert.rejects(f.engine.install());assert.ok(!f.calls.some(row=>row[0]==='install'));
});
test('missing release metadata is reported as unpublished without downloading',async t=>{
  const f=await setup(t);f.updater.checkForUpdates=async()=>{throw Object.assign(new Error('Missing channel'),{code:'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'});};
  assert.equal((await f.engine.check()).phase,'unpublished');assert.ok(!f.calls.some(row=>row[0]==='install'));
});
test('installer launch failure retains the backup and requests a fresh login',async t=>{
  const f=await setup(t);await f.engine.check();await f.engine.download();f.updater.quitAndInstall=()=>{throw new Error('Installer did not start');};
  await assert.rejects(f.engine.install());assert.equal(f.engine.status().requiresLogin,true);assert.equal(f.engine.status().phase,'downloaded');assert.equal((await fs.readdir(f.options.backupDirectory)).length,1);
});
test('updater error events after backend shutdown request login and allow retry',async t=>{
  const f=await setup(t);let reloads=0;
  const engine=localUpdates({...f.options,onInstallFailure:()=>reloads++});
  await engine.check();await engine.download();f.updater.quitAndInstall=()=>f.updater.emit('error',new Error('Installer missing'));
  await assert.rejects(engine.install());assert.equal(engine.status().requiresLogin,true);assert.equal(engine.status().phase,'downloaded');assert.equal(reloads,1);
  assert.equal((await fs.readdir(f.options.backupDirectory)).length,1);
});
