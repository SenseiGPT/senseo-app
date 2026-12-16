const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, randomBytes, createHash } = require('node:crypto');
const { exportLegacy, sourceSettings } = require('./legacy-export-client.cjs');
const { localBackend } = require('../electron/local-backend.cjs');

async function main() {
  const value = name => process.argv.find(argument => argument.startsWith('--' + name + '='))?.slice(name.length + 3);
  const schema = value('schema'), ownerId = value('owner'), coachId = value('coach');
  if (!schema || !ownerId || !coachId) throw new Error('Provide --schema, --owner and --coach explicitly; source selection is never inferred.');
  const root = path.resolve(__dirname, '../../.deployment-test', 'legacy-check-' + randomUUID()); await fs.mkdir(root, { recursive: true });
  const destination = path.join(root, 'converted.kclocal'), password = randomBytes(24).toString('base64url');
  const source = await sourceSettings(value('env') || path.resolve(__dirname, '../../backend/.env'));
  const result = await exportLegacy({ ...source, schema, ownerId, coachId, destination, username: 'migrationcheck', password });
  const report = result.report;
  assert.equal(report.userId, ownerId); assert.equal(report.coachId, coachId);
  await fs.writeFile(path.join(root, 'report.json'), JSON.stringify(report, null, 2), { flag: 'wx' });
  const backend = localBackend({ java: process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin/java.exe') : 'java',
    jar: path.resolve(__dirname, '../../backend/target/manager-1.0.0-SNAPSHOT.jar'), directory: path.join(root, 'restored') });
  let activeDocuments = 0;
  try {
    await backend.request('restore', { file: destination, recoveryKey: result.recoveryKey });
    const workspace = await backend.request('login', { username: 'migrationcheck', password });
    assert.equal(workspace.userId, ownerId); assert.equal(workspace.clubId, report.clubId); assert.equal(workspace.coachId, coachId);
    let members = 0;
    for (let page = 0; ; page++) { const list = await backend.request('member-profile', { operation: 'list', page }); members += list.items.length; if (!list.hasNext) break; }
    assert.equal(members, report.sourceCounts.athletes || 0);
    const documents = await backend.request('documents', { operation: 'list' });
    activeDocuments = documents.length;
    assert.ok(documents.every(document => document.id));
    for (const document of documents) {
      const target = path.join(root, randomUUID() + '.original');
      try {
        await backend.request('documents', { operation: 'download', id: document.id, destination: target });
        const bytes = await fs.readFile(target);
        assert.equal(bytes.length, document.fileSize);
        assert.equal(createHash('sha256').update(bytes).digest('hex'), report.files[report.documentFiles[document.id]].sha256);
      } finally { await fs.rm(target, { force: true }); }
    }
    console.log(JSON.stringify({ result: 'PASS legacy export, encrypted archive restore, preserved owner/club/coach IDs and all member rows', members, activeDocuments: documents.length, verifiedFiles: Object.keys(report.files).length, coachIdentityRebound: report.coachIdentityRebound, report: path.join(root, 'report.json') }));
  } finally { await backend.stop(); }
  if (process.argv.includes('--ui')) {
    const uiRoot=path.join(root,'ui');await fs.mkdir(uiRoot);
    const { spawn }=require('node:child_process');
    const child=spawn(path.resolve(__dirname,'../node_modules/electron/dist/electron.exe'),[path.join(__dirname,'check-legacy-ui.cjs'),'--bundled-runtime'],{
      windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,DOJO_LEGACY_UI_TEST:JSON.stringify({root:uiRoot,archive:destination,recoveryKey:result.recoveryKey,username:'migrationcheck',password,expectedMembers:report.sourceCounts.athletes,expectedDocuments:activeDocuments,expectedSessions:report.sourceCounts.training_details})}
    });
    child.stdout.pipe(process.stdout);child.stderr.pipe(process.stderr);
    const exit=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('exit',resolve);});assert.equal(exit,0,'Legacy UI check failed');
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
