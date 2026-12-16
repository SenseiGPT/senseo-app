const { app, dialog } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const settings = JSON.parse(process.env.DOJO_LEGACY_UI_TEST || '{}');
delete process.env.DOJO_LEGACY_UI_TEST;
if (!settings.root || !settings.archive || !settings.recoveryKey) throw new Error('Provide isolated migration test settings');
const key = path.join(settings.root, 'ui-recovery.key');
app.setPath('userData', settings.root);
process.argv.push('--local-preview');
dialog.showOpenDialog = async (_, options) => ({ canceled: false, filePaths: [options.filters[0].extensions[0] === 'key' ? key : settings.archive] });
app.on('browser-window-created', (_, window) => {
  window.hide(); window.webContents.setBackgroundThrottling(false);
  window.webContents.once('did-finish-load', async () => {
    const evaluate = expression => window.webContents.executeJavaScript(expression);
    const wait = async expression => {
      for (let attempt=0;attempt<200;attempt++) { if(await evaluate(expression))return; await new Promise(resolve=>setTimeout(resolve,100)); }
      throw new Error('Converted data UI did not reach expected state');
    };
    try {
      await fs.writeFile(key, settings.recoveryKey, {flag:'wx',mode:0o600});
      await wait("[...document.querySelectorAll('button')].some(button=>button.textContent==='Възстанови архив')");
      await evaluate("[...document.querySelectorAll('button')].find(button=>button.textContent==='Възстанови архив').click()");
      await wait("document.querySelector('h1')?.textContent==='Вход в клуба'");
      await evaluate(`(() => { for(const [id,value] of Object.entries(${JSON.stringify({'local-user':settings.username,'local-password':settings.password})})) { const input=document.getElementById(id); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true})); } document.querySelector('main form').requestSubmit(); })()`);
      await wait("!!document.querySelector('.roster-list .select-row')");
      const members=await evaluate("(async()=>{let count=0;for(let page=0;;page++){const result=await window.localDojo.memberProfile({operation:'list',page});count+=result.items.length;if(!result.hasNext)return count;}})()");
      assert.equal(members,settings.expectedMembers);
      await evaluate("document.querySelector('.roster-list .select-row').click()");
      await wait("!!document.querySelector('.member-tabs')");
      await evaluate("document.querySelector('[aria-label=Документи]').click()");
      await wait("!!document.querySelector('article') || document.body.textContent.includes('Няма документи')");
      assert.equal(await evaluate("window.localDojo.documents({operation:'list'}).then(rows=>rows.length)"),settings.expectedDocuments);
      assert.equal(await evaluate("window.localDojo.training({operation:'sessions'}).then(rows=>rows.length)"),settings.expectedSessions);
      await evaluate("document.querySelector('[aria-label=Лагери]').click()");
      await wait("!!document.querySelector('.event-directory-list button')");
      await evaluate("document.querySelector('.event-directory-list button').click()");
      await wait("!!document.querySelector('.camper-entry')");
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button=>button.textContent==='Стаи').click()");
      await wait("!!document.querySelector('.planning-card')");
      await evaluate("document.querySelector('[aria-label=Изпити]').click()");
      await wait("!!document.querySelector('.event-directory-list button')");
      await evaluate("document.querySelector('.event-directory-list button').click()");
      await wait("!!document.querySelector('.planning-header')");
      console.log('PASS original Electron UI restored real legacy members, profile, documents, training, camp rooms and exams.');
    } catch(error) { console.error(error.message); process.exitCode=1; }
    finally { await fs.rm(key,{force:true});app.exit(process.exitCode||0); }
  });
});
setTimeout(()=>{console.error('Legacy UI check timed out');app.exit(1);},90000).unref();
require('../electron/local-main.cjs');
