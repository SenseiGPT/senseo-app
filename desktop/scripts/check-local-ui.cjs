const { app, dialog, nativeImage, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const { randomUUID, randomBytes } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const root = path.join(require('node:os').tmpdir(), `dojo-ui-${randomUUID()}`);
const key = path.join(root, 'test.key');
const archive = path.join(root, 'test.kclocal');
const photo = path.join(root, 'profile.png');
const documentSource = path.join(root, 'original.pdf');
const documentDownload = path.join(root, 'downloaded.pdf');
const automaticFolder = path.join(root, 'automatic-archives');
const documentBytes = Buffer.from('%PDF-1.4\nTest member document\n%%EOF');
const restoreScenario = process.argv.includes('--restore-test');
const resumeSetupScenario = process.argv.includes('--resume-setup-test');
const passwordScenario = process.argv.includes('--password-test');
const updateScenario = process.argv.includes('--update-ui-test');
const versionScenario = process.argv.includes('--version-test');
let updateState = { phase: 'idle', currentVersion: '2.0.0', message: 'Не е проверявано за обновяване.' };
if (updateScenario) {
  // Test-only IPC responses: never download or launch an installer during a UI check.
  const register = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (channel, handler) => register(channel, channel === 'dojo:update-status' ? () => updateState
    : channel === 'dojo:update-check' ? () => (updateState = { ...updateState, phase: 'available', version: '2.0.1', message: 'Налична е нова версия: 2.0.1.' })
    : channel === 'dojo:update-download' ? async () => {
      updateState = { ...updateState, phase: 'downloading', percent: 45, message: 'Изтегляне: 45%' };
      await new Promise(resolve => setTimeout(resolve, 3500));
      return updateState = { ...updateState, phase: 'downloaded', message: 'Новата версия е готова за инсталиране.' };
    } : channel === 'dojo:update-install' ? async () => { throw new Error('Обновяването е спряно, защото архивът не завърши. Провери свободното място и опитай отново.'); }
    : handler);
}
app.setPath('userData', root);
process.argv.push('--local-preview');
dialog.showSaveDialog = async (_, options) => ({ canceled: false, filePath: options.defaultPath.endsWith('.key') ? key : options.defaultPath.endsWith('.kclocal') ? archive : documentDownload });
dialog.showOpenDialog = async (_, options) => ({ canceled: false, filePaths: [options.properties?.includes('openDirectory') ? automaticFolder : options.filters[0].extensions[0] === 'key' ? key : archive] });

function backendOptions(directory) {
  const { localRuntimePaths } = require('../electron/local-runtime.cjs');
  return { ...localRuntimePaths({ packaged: process.argv.includes('--bundled-runtime'), resourcesPath: path.resolve(__dirname, '../.native-runtime'), javaHome: process.env.JAVA_HOME }), directory };
}

async function prepareArchive() {
  const { localBackend } = require('../electron/local-backend.cjs');
  const backend = localBackend(backendOptions(path.join(root, 'source')));
  try {
    const setup = await backend.request('onboard', {
      club: 'Възстановен клуб', owner: 'Тестов Сенсей', username: 'sensei', password: 'test-local-password-123',
    });
    const member = await backend.request('member-profile', { operation: 'save', firstName: 'Мария', lastName: 'Петрова', dateOfBirth: '2010-03-05',
      phone: '0888000000', guardians: [{ fullName: 'Родител Тестов', relation: 'MOTHER', primaryContact: true }] });
    await backend.request('member-photo-save', { id: member.id, file: photo });
    await backend.request('documents', { operation: 'upload', member: member.id, file: documentSource, title: 'Тестов документ', type: 'MEDICAL_CERTIFICATE' });
    await backend.request('documents', { operation: 'upload', file: documentSource, title: 'Клубен одит', type: 'OTHER', category: 'CLUB_LEGAL' });
    const month = new Date().toISOString().slice(0, 7);
    await backend.request('payments', { operation: 'generate', month });
    await backend.request('payments', { operation: 'mark', month, member: member.id, paid: true });
    const now = new Date();
    await backend.request('training', { operation: 'generate', year: now.getFullYear(), month: now.getMonth() + 1,
      programGroup: 'SMALL_GROUP', trainingDays: ['MONDAY'], startTime: '19:00', endTime: '20:30', location: 'Dojo' });
    const sessions = await backend.request('training', { operation: 'sessions' });
    const exercise = await backend.request('training', { operation: 'create-exercise', name: 'Тестов кихон', category: 'KIHON', description: 'Тестов план' });
    await backend.request('training', { operation: 'add-item', id: sessions[0].id, exerciseId: exercise.id, revision: 0, durationMin: 15 });
    await backend.request('training', { operation: 'record', id: sessions[0].id, athleteId: member.id, status: 'PRESENT', revision: 0 });
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    const tournament = await backend.request('tournaments', { operation: 'create', name: 'Тестова купа', tournamentDate: tomorrow.toISOString().slice(0, 10), tournamentType: 'NATIONAL' });
    const entry = await backend.request('tournaments', { operation: 'add-entry', id: tournament.id, athleteId: member.id, ageCategory: 'U18' });
    await backend.request('tournaments', { operation: 'update-entry', id: tournament.id, entryId: entry.id, revision: entry.revision, attended: true, placement: '1' });
    const vehicleId = randomUUID();
    await backend.request('tournaments', { operation: 'vehicle', id: tournament.id, vehicleId, revision: 0, label: 'Кола на клуба', driverName: 'Родител Тестов', passengerSeats: 2 });
    await backend.request('tournaments', { operation: 'assign', id: tournament.id, vehicleId, revision: 1, athleteId: member.id });
    await backend.request('documents', { operation: 'upload', tournamentId: tournament.id, member: member.id, file: documentSource, title: 'Турнирна декларация', type: 'OTHER' });
    await backend.request('tournaments', { operation: 'photo-upload', id: tournament.id, file: photo });
    const largeImage = nativeImage.createFromBitmap(randomBytes(1024 * 1024 * 4), { width: 1024, height: 1024 });
    const largeBytes = largeImage.toPNG();
    assert.ok(largeBytes.length > 1024 * 1024);
    const largeSource = path.join(root, 'large-photo.png'); await fs.writeFile(largeSource, largeBytes);
    const largePhoto = await backend.request('tournaments', { operation: 'photo-upload', id: tournament.id, file: largeSource });
    const originalContent = await backend.request('tournaments', { operation: 'photo-content', photoId: largePhoto.id });
    assert.deepEqual(Buffer.from(originalContent.data, 'base64'), largeBytes);
    const exam = await backend.request('exams', { operation: 'create', title: 'Възстановен изпит', examDate: new Date().toISOString().slice(0, 10), location: 'Dojo' });
    await backend.request('exams', { operation: 'price', id: exam.exam.id, revision: 0, rank: 'ORANGE_8', examFee: 20, beltPrice: 10 });
    await backend.request('exams', { operation: 'participant', id: exam.exam.id, revision: 1, athleteId: member.id, targetRank: 'ORANGE_8' });
    await backend.request('exams', { operation: 'payment', id: exam.exam.id, revision: 2, athleteId: member.id, examPaid: true, beltPaid: false });
    await backend.request('exams', { operation: 'complete', id: exam.exam.id, revision: 3, results: [{ athleteId: member.id, outcome: 'PASSED' }] });
    const campEnd = new Date(); campEnd.setDate(campEnd.getDate() + 5);
    const camp = await backend.request('camps', { operation: 'create', title: 'Възстановен лагер', startDate: new Date().toISOString().slice(0, 10), endDate: campEnd.toISOString().slice(0, 10), location: 'Dojo', campFee: 200 });
    const campId = camp.camp.id, roomId = randomUUID(), campVehicle = randomUUID();
    await backend.request('camps', { operation: 'participant', id: campId, revision: 0, athleteId: member.id, feeAmount: 200, feePaid: false, roomId: null });
    await backend.request('camps', { operation: 'room', id: campId, revision: 1, roomId, name: 'Стая на клуба', capacity: 2 });
    await backend.request('camps', { operation: 'participant', id: campId, revision: 2, athleteId: member.id, feeAmount: 200, feePaid: true, roomId });
    await backend.request('camps', { operation: 'exam', id: campId, revision: 3, examId: exam.exam.id });
    await backend.request('camps', { operation: 'vehicle', id: campId, revision: 0, vehicleId: campVehicle, label: 'Кола за лагера', driverName: 'Родител Тестов', passengerSeats: 2 });
    await backend.request('camps', { operation: 'assign', id: campId, revision: 1, vehicleId: campVehicle, athleteId: member.id });
    await backend.request('documents', { operation: 'upload', campId, member: member.id, file: documentSource, title: 'Лагерна декларация', type: 'OTHER' });
    await backend.request('backup', { file: archive });
    await fs.writeFile(key, setup.recoveryKey, { flag: 'wx' });
  } finally { await backend.stop(); }
}

app.on('browser-window-created', (_, window) => {
  window.hide();
  window.webContents.setBackgroundThrottling(false);
  window.webContents.once('did-finish-load', async () => {
    const evaluate = async script => {
      const result = await window.webContents.executeJavaScript(`(() => {
        try { return { value: eval(${JSON.stringify(script)}) }; }
        catch (error) { return { error: error.message }; }
      })()`);
      if (result.error) throw new Error(`${result.error}\n${script}`);
      return result.value;
    };
    const waitFor = async script => {
      for (let attempt = 0; attempt < 100; attempt++) {
        if (await evaluate(script)) return;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      const state = await evaluate(`({ title: document.querySelector('h2')?.textContent,
        invalid: [...document.querySelectorAll('input:invalid, select:invalid')].map(field => [field.id, field.validationMessage]),
        error: document.querySelector('[role=alert]')?.textContent,
        empty: document.body.textContent.includes('Още няма записани членове') })`);
      throw new Error(`Missing expected UI state: ${script} ${JSON.stringify(state)}`);
    };
    const click = label => evaluate(`[...document.querySelectorAll('button')].find(button => button.textContent === ${JSON.stringify(label)}).click()`);
    const fill = fields => evaluate(`(() => {
      for (const [id, value] of Object.entries(${JSON.stringify(fields)})) {
        const field = document.getElementById(id);
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, value);
        field.dispatchEvent(new Event('input', { bubbles: true }));
        field.dispatchEvent(new Event('change', { bubbles: true }));
      }
    })()`);
    const submit = async fields => {
      await fill(fields);
      await evaluate("(document.querySelector('dialog[open] form') ?? document.querySelector('main form')).requestSubmit()");
    };
    const selectFile = async (selector, file) => {
      const session = window.webContents.debugger;
      session.attach('1.3');
      try {
        const { root: document } = await session.sendCommand('DOM.getDocument');
        const { nodeId } = await session.sendCommand('DOM.querySelector', { nodeId: document.nodeId, selector });
        assert.ok(nodeId);
        await session.sendCommand('DOM.setFileInputFiles', { nodeId, files: [file] });
      } finally { session.detach(); }
    };
    try {
      await fs.mkdir(root, { recursive: true });
      await fs.mkdir(automaticFolder);
      await fs.writeFile(photo, nativeImage.createFromBitmap(Buffer.alloc(16, 255), { width: 2, height: 2 }).toPNG());
      await fs.writeFile(documentSource, documentBytes);
      await waitFor("[...document.querySelectorAll('button')].some(b => b.textContent === 'Създай клуб')");
      await waitFor("!!document.querySelector('.app-version')");
      if (versionScenario) {
        assert.equal(await evaluate("document.querySelector('.app-version').textContent"),'v'+require('../package.json').version);
        for(const width of [375,768,1280,1536]) {
          window.setContentSize(width,900); await new Promise(resolve=>setTimeout(resolve,100));
          assert.ok(await evaluate("(()=>{const r=document.querySelector('.app-version').getBoundingClientRect(),logo=document.querySelector('.brand-mark').getBoundingClientRect();return r.left>=0 && r.right<=innerWidth && r.bottom<=logo.top && Math.abs(r.left-logo.left)<1 && document.documentElement.scrollWidth<=innerWidth})()"),'Version label must sit above the logo at '+width);
          if([375,1280].includes(width)) {
            const screenshot=await window.webContents.capturePage(undefined,{stayHidden:true});const destination=path.join(root,'version-'+width+'.png');
            await fs.writeFile(destination,screenshot.toPNG());console.log('PREVIEW '+destination);
          }
        }
        console.log('PASS first-run version label uses the running app version and remains visible at four widths.');app.quit();return;
      }
      assert.equal(await evaluate('window.desktopApp === undefined'), true);
      const credentials = { 'local-user': 'sensei', 'local-password': 'test-local-password-123' };
      if (resumeSetupScenario) {
        const { localBackend } = require('../electron/local-backend.cjs');
        const seed = localBackend(backendOptions(path.join(root, 'installation')));
        let expectedKey;
        try {
          const setup = await seed.request('onboard', { club: 'Незавършена настройка', owner: 'Тестов Сенсей', username: 'sensei', password: 'test-local-password-123' });
          expectedKey = setup.recoveryKey;
        } finally { await seed.stop(); }
        await evaluate('location.reload()');
        await waitFor("document.querySelector('h1')?.textContent === 'Вход в клуба'");
        await submit(credentials);
        await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent === 'Запази ключа')");
        assert.equal(await evaluate('window.localDojo.recoveryKey === undefined'), true);
        await click('Запази ключа');
        await waitFor("!!document.querySelector('.roster-list') || document.body.textContent.includes('Още няма записани членове')");
        assert.equal((await fs.readFile(key, 'utf8')).trim(), expectedKey);
        console.log('PASS interrupted setup resumes key export after native backend restart without exposing the key to the renderer.');
        app.quit(); return;
      }
      if (restoreScenario) {
        await prepareArchive();
        await click('Възстанови архив');
        await waitFor("document.body.textContent.includes('Архивът е възстановен.')");
        await submit(credentials);
        await waitFor("document.querySelector('.roster-list')?.textContent.includes('Мария Петрова')");
        await evaluate("document.querySelector('.roster-list .select-row').click()");
        await waitFor("document.querySelector('.member-tabs') !== null");
        await waitFor("document.querySelector('.photo-editor img')?.naturalWidth === 2");
        await click('Допълнителни детайли');
        await waitFor("document.querySelector('.member-guardian-list')?.textContent.includes('Родител Тестов')");
        await click('Състезания');
        await waitFor("document.querySelector('.member-tabs') && document.body.textContent.includes('Тестова купа')");
        await evaluate("document.querySelector('[aria-label=Турнири]').click()");
        await waitFor("document.body.textContent.includes('Тестова купа')");
        await evaluate("document.querySelector('.tournament-row, .tournament-card').click()");
        await waitFor("document.querySelector('.entry-row')?.textContent.includes('Мария Петрова')");
          await click('Снимки');
          await waitFor("document.querySelector('.tournament-photo-tile img')?.naturalWidth === 2");
          await evaluate("document.querySelector('.tournament-photo-tile').click()");
          await waitFor("document.querySelector('.tournament-photo-preview')?.naturalWidth === 2");
          await evaluate("document.querySelector('.modal-dismiss').click()");
          await click('Транспорт');
          await waitFor("document.querySelector('.planning-card')?.textContent.includes('Кола на клуба') && document.querySelector('.planning-names')?.textContent.includes('Мария Петрова')");
          await evaluate("[...document.querySelectorAll('.tournament-tabs button')].find(button => button.textContent === 'Документи').click()");
          await waitFor("document.querySelector('.planning-rows')?.textContent.includes('Турнирна декларация')");
          await evaluate("document.querySelector('[aria-label=Изпити]').click()");
          await waitFor("document.querySelector('.event-directory-list')?.textContent.includes('Възстановен изпит')");
          await evaluate("document.querySelector('.event-directory-list button').click()");
          await waitFor("document.querySelector('.exam-participant-list')?.textContent.includes('Мария Петрова') || document.querySelector('[aria-label=\"Участници в изпита\"]')?.textContent.includes('Мария Петрова')");
          await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Резултати').click()");
          await waitFor("document.querySelector('.exam-result-row [data-outcome=PASSED]') !== null");
          await evaluate("document.querySelector('[aria-label=Лагери]').click()");
          await waitFor("document.querySelector('.event-directory-list')?.textContent.includes('Възстановен лагер')");
          await evaluate("document.querySelector('.event-directory-list button').click()");
          await waitFor("document.querySelector('.camper-entry')?.textContent.includes('Мария Петрова') && document.querySelector('.camper-entry')?.textContent.includes('Стая на клуба') && document.querySelector('.camper-entry')?.textContent.includes('Кола за лагера')");
          await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Плащания').click()");
          await waitFor("document.querySelector('.camp-payment-progress')?.textContent.includes('1 от 1 платили')");
          await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Стаи').click()");
          await waitFor("document.querySelector('.planning-card')?.textContent.includes('Стая на клуба') && document.querySelector('.planning-names')?.textContent.includes('Мария Петрова')");
          await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Документи').click()");
          await waitFor("document.querySelector('.planning-rows')?.textContent.includes('Лагерна декларация')");
          await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Участници').click()");
          await waitFor("!!document.querySelector('.camper-entry')");
          await evaluate("document.querySelector('.camper-entry').click()");
          await waitFor("document.querySelector('dialog')?.textContent.includes('Лагерна декларация')");
          await evaluate("document.querySelector('.modal-dismiss').click()");
          await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Изпит').click()");
          await waitFor("document.querySelector('.camp-exam-link-card')?.textContent.includes('Възстановен изпит')");
          await evaluate("document.querySelector('.camp-exam-link-card button').click()");
          await waitFor("document.querySelector('.exam-planner') !== null || document.querySelector('.planning-header')?.textContent.includes('Възстановен изпит')");
        await evaluate("document.querySelector('[aria-label=Членове]').click()");
        await waitFor("!!document.querySelector('.roster-list .select-row')");
        await evaluate("document.querySelector('.roster-list .select-row').click()");
        await waitFor("!!document.querySelector('.member-tabs')");
        await evaluate("[...document.querySelectorAll('.member-tabs button')].find(button => button.textContent === 'Плащания').click()");
        await waitFor("document.querySelector('.member-payment-row')?.textContent.includes('Платено')");
        await evaluate("[...document.querySelectorAll('.member-tabs button')].find(button => button.textContent === 'Документи').click()");
        await waitFor("document.body.textContent.includes('Тестов документ')");
        await click('Изтегли');
        for (let attempt = 0; attempt < 50; attempt++) {
          if (await fs.stat(documentDownload).catch(() => null)) break;
          await new Promise(resolve => setTimeout(resolve, 100));
        }
        assert.deepEqual(await fs.readFile(documentDownload), documentBytes);
        await evaluate("document.querySelector('[aria-label=Документи]').click()");
        await click('Правни документи и одити');
        await waitFor("document.querySelector('article')?.textContent.includes('Клубен одит')");
        assert.equal(await evaluate("document.querySelectorAll('article').length"), 1);
        await evaluate("document.querySelector('[aria-label=Тренировки]').click()");
        await waitFor("!!document.querySelector('.training-event')");
        await evaluate("document.querySelector('.training-event').click()");
        await waitFor("document.querySelector('.exercise-list')?.textContent.includes('Тестов кихон')");
        await waitFor("document.querySelector('.attendance-row [role=combobox]')?.value === 'Присъства' && !document.querySelector('.attendance-row [role=combobox]').disabled");
        const attendanceId = await evaluate("document.querySelector('.attendance-row [role=combobox]').id");
        await evaluate(`document.getElementById(${JSON.stringify(attendanceId)}).click()`);
        await waitFor(`!!document.getElementById(${JSON.stringify(attendanceId + '-options')})?.matches(':popover-open')`);
        await evaluate("[...document.querySelectorAll('[role=option]')].find(option => option.textContent.trim() === 'Извинен').click()");
        await waitFor("document.querySelector('.attendance-row [role=combobox]')?.value === 'Извинен'");
          console.log('PASS real Electron restored members, files, payments, training, tournaments, belt exams and all camp planning relationships.');
        app.quit();
        return;
      }
      await click('Създай клуб');
      await waitFor("!!document.getElementById('local-owner')");
      for (const width of [375, 768, 1280, 1536]) {
        window.setContentSize(width, 900);
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Overflow at ${width}`);
      }
      await submit({ 'local-club': 'Тестов клуб', 'local-owner': 'Тестов Сенсей', ...credentials });
      await waitFor("document.querySelector('h1')?.textContent === 'Тестов клуб'");
      await click('Запази ключа');
      await waitFor("document.querySelector('.roster-list') !== null");
      assert.equal((await fs.readFile(key, 'utf8')).trim().length, 43);
      if (process.argv.includes('--event-directory-test')) {
        await require('./event-directory-checks.cjs')({ window, evaluate, waitFor, click, fill });
        app.quit(); return;
      }
      if (passwordScenario) {
        const newPassword = 'updated-local-password-456', recoveredPassword = 'recovered-local-password-789';
        const verifyBackground = async label => {
          for (const width of [375,768,1280,1536,1920]) {
            window.setContentSize(width,900); await new Promise(resolve=>setTimeout(resolve,80));
            assert.ok(await evaluate("(() => {const b=document.querySelector('.local-dojo').getBoundingClientRect();return b.left===0 && Math.abs(b.right-innerWidth)<1 && b.height>=innerHeight && document.documentElement.scrollWidth<=innerWidth})()"), label+' must fill the window at '+width);
            if ([375,1920].includes(width)) {
              await waitFor("getComputedStyle(document.querySelector('.local-dojo-panel')).opacity==='1'");
              const screenshot = await window.webContents.capturePage(undefined,{stayHidden:true});
              const destination = path.join(root,label.startsWith('Login')?'password-login-'+width+'.png':'password-recovery-'+width+'.png');
              await fs.writeFile(destination,screenshot.toPNG()); console.log('PREVIEW '+destination);
            }
          }
        };
        await evaluate("document.querySelector('[aria-label=\"Отвори настройките\"]').click()");
        await waitFor("!!document.getElementById('local-security-title')"); await click('Смени паролата');
        for (const width of [375,768,1280,1536,1920]) {
          window.setContentSize(width,900); await new Promise(resolve=>setTimeout(resolve,80));
          assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth'),'Password settings overflow at '+width);
          assert.ok(await evaluate("[...document.querySelectorAll('.local-security button')].every(b=>b.getBoundingClientRect().height>=44)"),'Password touch targets at '+width);
        }
        await fill({'change-current':'wrong-password','change-password':newPassword,'change-confirmation':newPassword});
        await evaluate("document.querySelector('.local-password-form').requestSubmit()");
        await waitFor("document.querySelector('.local-password-form [role=alert]')?.textContent.includes('Невалидно')");
        await fill({'change-current':credentials['local-password'],'change-confirmation':'mismatched-password'});
        await evaluate("document.querySelector('.local-password-form').requestSubmit()");
        await waitFor("document.body.textContent.includes('Двете пароли не съвпадат.')");
        await fill({'change-confirmation':newPassword}); await evaluate("document.querySelector('.local-password-form').requestSubmit()");
        await waitFor("document.querySelector('h1')?.textContent==='Вход в клуба'");
        await verifyBackground('Login background');
        await submit(credentials); await waitFor("document.querySelector('[role=alert]')?.textContent.includes('Невалидно')");
        await submit({...credentials,'local-password':newPassword}); await waitFor("!!document.querySelector('.roster-list')");
        await evaluate("document.querySelector('[aria-label=Изход]').click()"); await waitFor("document.querySelector('h1')?.textContent==='Вход в клуба'");
        await click('Забравена парола'); await waitFor("document.querySelector('h1')?.textContent==='Възстанови достъпа'");
        await verifyBackground('Recovery background');
        const originalKey=await fs.readFile(key,'utf8'); await fs.writeFile(key,'x'.repeat(43));
        await fill({'recovery-password':recoveredPassword,'recovery-confirmation':recoveredPassword});
        await evaluate("document.querySelector('.local-password-form').requestSubmit()");
        await waitFor("document.querySelector('.local-password-form [role=alert]')?.textContent.includes('Ключът не е валиден')");
        await fs.writeFile(key,originalKey); await evaluate("document.querySelector('.local-password-form').requestSubmit()");
        await waitFor("document.querySelector('h1')?.textContent==='Вход в клуба' && document.getElementById('local-user')?.value==='sensei'");
        await submit({...credentials,'local-password':recoveredPassword}); await waitFor("!!document.querySelector('.roster-list')");
        assert.ok((await fs.readdir(path.join(root,'before-password-changes'))).filter(name=>name.endsWith('.kclocal')).length===2);
        console.log('PASS password UI: current-password verification, confirmation, change/relogin, invalid recovery key, recovery with original key and full-window backgrounds at five widths.');
        app.quit(); return;
      }
      if (updateScenario) {
        await evaluate("document.querySelector('[aria-label=\"Отвори настройките\"]').click()");
        await waitFor("!!document.querySelector('#local-update-title')");
        await click('Провери за обновяване');
        await waitFor("!!document.querySelector('[aria-label=\"Нова версия на приложението\"]')");
        await click('По-късно');
        await waitFor("!document.querySelector('[aria-label=\"Нова версия на приложението\"]')");
        await click('Изтегли новата версия');
        await waitFor("!!document.querySelector('progress[value=\"45\"]')");
        await waitFor("[...document.querySelectorAll('button')].some(b => b.textContent === 'Архивирай и обнови' && !b.disabled)");
        await evaluate("document.querySelector('.local-notifications button').click()");
        await waitFor("document.querySelector('.local-notifications [role=alert]')?.textContent.includes('архивът не завърши')");
        assert.equal(await evaluate("document.querySelector('.local-notifications [role=alert]').textContent.includes('Error invoking')"), false);
        for (const width of [375, 768, 1280, 1536]) {
          window.setContentSize(width, 900); await new Promise(resolve => setTimeout(resolve, 100));
          assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Update UI overflow at ${width}`);
          assert.ok(await evaluate("[...document.querySelectorAll('.local-update-panel button')].every(b => b.getBoundingClientRect().height >= 44)"), `Update touch targets at ${width}`);
          if ([375, 1280].includes(width)) {
            await evaluate("document.getElementById('local-update-title').scrollIntoView({block:'start'})");
            const screenshot = await window.webContents.capturePage(undefined, { stayHidden: true });
            const destination = path.join(root, `updates-${width}.png`); await fs.writeFile(destination, screenshot.toPNG()); console.log('PREVIEW ' + destination);
          }
        }
        console.log('PASS update UI: check, dismiss, download progress, archive failure and retry controls at four screen widths.');
        app.quit(); return;
      }
      await click('Добави член +');
      await waitFor("!!document.getElementById('field-1')");
      await fill({ 'field-1': 'Мария', 'field-2': 'Петрова', 'field-3': '2010-03-05', 'field-4': '0888000000' });
      await click('Добави настойник +');
      await waitFor("!!document.getElementById('guardian-name-0')");
      await fill({ 'guardian-name-0': 'Родител Тестов' });
      await evaluate("document.getElementById('guardian-relation-0').click()");
      await waitFor("!!document.querySelector('#guardian-relation-0-options:popover-open [role=option]')");
      await evaluate("[...document.querySelectorAll('#guardian-relation-0-options [role=option]')].find(option => option.textContent.trim() === 'Майка').click()");
      await submit({});
      await waitFor("document.querySelector('.member-tabs') !== null");
      const debuggerSession = window.webContents.debugger;
      debuggerSession.attach('1.3');
      try {
        const { root: document } = await debuggerSession.sendCommand('DOM.getDocument');
        const { nodeId } = await debuggerSession.sendCommand('DOM.querySelector', { nodeId: document.nodeId, selector: '#profile-photo' });
        assert.ok(nodeId);
        await debuggerSession.sendCommand('DOM.setFileInputFiles', { nodeId, files: [photo] });
        await waitFor("document.querySelector('.photo-editor img')?.naturalWidth === 2");
      } finally { debuggerSession.detach(); }
      await evaluate("[...document.querySelectorAll('.member-tabs button')].find(button => button.textContent === 'Документи').click()");
      await click('Добави документ +');
      await waitFor("!!document.getElementById('athlete-document-title')");
      await fill({ 'athlete-document-title': 'Тестов документ' });
      await selectFile('#field-15', documentSource);
      await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.body.textContent.includes('Тестов документ')");
      await click('Допълнителни детайли');
      await waitFor("document.querySelector('.member-guardian-list')?.textContent.includes('Родител Тестов')");
      await evaluate("document.querySelector('[aria-label=\"Действия за Лични данни\"]').click()");
      await waitFor("!!document.querySelector('.widget-menu:popover-open [role=menuitem]')");
      await evaluate("document.querySelector('.widget-menu:popover-open [role=menuitem]').click()");
      await waitFor("!!document.getElementById('edit-last-name')");
      for (const width of [375, 768, 1280, 1536]) {
        window.setContentSize(width, 900);
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Members form overflow at ${width}`);
      }
      await submit({ 'edit-last-name': 'Иванова' });
      await waitFor("document.querySelector('.page-header h2')?.textContent === 'Мария Иванова'");
      await click('← Към членовете');
      await waitFor("!!document.getElementById('athlete-search')");
      await fill({ 'athlete-search': 'петрова' });
      await waitFor("document.body.textContent.includes('Няма съвпадащи членове')");
      await evaluate("document.querySelector('[aria-label=Документи]').click()");
      await waitFor("document.body.textContent.includes('Библиотека с документи')");
      await click('Правни документи и одити');
      await click('Добави документ +');
      await waitFor("!!document.getElementById('document-title')");
      await fill({ 'document-title': 'Клубен одит' });
      await selectFile('#document-file', documentSource);
      await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('article')?.textContent.includes('Клубен одит')");
      await click('Документи на членове');
      await waitFor("document.querySelector('article')?.textContent.includes('Тестов документ')");
      assert.equal(await evaluate("document.querySelectorAll('article').length"), 1);
      await evaluate("document.querySelector('[aria-label=Плащания]').click()");
      await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Генерирай месеца')");
      await click('Генерирай месеца');
      await waitFor("document.querySelectorAll('.action-row .primary-button').length === 1");
      await evaluate("document.querySelector('.action-row .primary-button').click()");
      await waitFor("document.querySelector('.soft-badge')?.textContent.includes('Платени: 1 / Общо: 1')");
      await click('Генерирай месеца');
      await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Генерирай месеца' && !button.disabled)");
      assert.equal(await evaluate("document.querySelectorAll('.action-row').length"), 1);
      await evaluate("document.querySelector('[aria-label=Тренировки]').click()");
      await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent === 'Планирай тренировки +')");
      await click('Планирай тренировки +');
      await waitFor("!!document.getElementById('training-group')");
      await evaluate("document.getElementById('training-group').click()");
      await waitFor("!!document.querySelector('#training-group-options:popover-open')");
      await evaluate("[...document.querySelectorAll('#training-group-options [role=option]')].find(option => option.textContent === 'Малка група').click()");
      await submit({});
      await waitFor("document.querySelector('dialog')?.textContent.includes('Създадени:')");
      await evaluate("document.querySelector('.modal-dismiss').click()");
      await waitFor("!!document.querySelector('.training-event')");
      await evaluate("document.querySelector('.training-event').click()");
      await waitFor("!!document.querySelector('.attendance-row')");
      await click('Добави упражнение +');
      await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent === 'Създай ново')");
      await click('Създай ново');
      await waitFor("!!document.querySelector('dialog input[placeholder=\"Комбинации с преден ритник\"]')");
      const exerciseInput = await evaluate("document.querySelector('dialog input[placeholder=\"Комбинации с преден ритник\"]').id");
      await submit({ [exerciseInput]: 'Нов локален кихон', 'session-exercise-duration': '15' });
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.exercise-list')?.textContent.includes('Нов локален кихон')");
      await evaluate("document.querySelector('[aria-label=Турнири]').click()");
      await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Създай турнир +')");
      await click('Създай турнир +');
      await waitFor("!!document.getElementById('field-17')");
      const tournamentDate = new Date(); tournamentDate.setDate(tournamentDate.getDate() + 1);
      await submit({ 'field-17': 'Нова локална купа', 'field-19': tournamentDate.toISOString().slice(0, 10), 'field-21': 'Клубен организатор' });
      await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent === 'Добави участник +')");
      await click('Добави участник +');
      await waitFor("!!document.getElementById('field-24')");
      await evaluate("document.getElementById('field-24').click()");
      await waitFor("!!document.querySelector('#field-24-options:popover-open')");
      await evaluate("[...document.querySelectorAll('#field-24-options [role=option]')].find(option => option.textContent.trim() === 'Мария Иванова').click()");
      await submit({});
      await waitFor("document.querySelector('.entry-row')?.textContent.includes('Мария Иванова')");
      await evaluate("document.querySelector('.entry-row .widget-menu-trigger').click()");
      await waitFor("!!document.querySelector('.widget-menu:popover-open [role=menuitem]')");
      await evaluate("document.querySelector('.widget-menu:popover-open [role=menuitem]').click()");
      await waitFor("!!document.getElementById('planning-age-category')");
      await evaluate("document.getElementById('planning-age-category').click()");
      await waitFor("!!document.querySelector('#planning-age-category-options:popover-open')");
      await evaluate("document.querySelector('#planning-age-category-options [data-value=U18]').click()");
      await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.entry-row')?.textContent.includes('до 18 год.')");
      await click('Снимки');
      await waitFor("document.body.textContent.includes('Все още няма снимки от турнира')");
      await click('Добави снимки +');
      await waitFor("!!document.getElementById('tournament-photo-files')");
      await selectFile('#tournament-photo-files', photo);
      await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.tournament-photo-tile img')?.naturalWidth === 2");
      await evaluate("document.querySelector('.tournament-photo-tile').click()");
      await waitFor("document.querySelector('.tournament-photo-preview')?.naturalWidth === 2");
      for (const width of [375, 768, 1280, 1536]) {
        window.setContentSize(width, 900);
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Tournament photo overflow at ${width}`);
      }
      await evaluate("document.querySelector('.modal-dismiss').click()");
      await click('Транспорт');
      await waitFor("document.body.textContent.includes('Все още няма уговорени коли.')");
      await click('Добави кола +');
      await waitFor("!!document.querySelector('dialog input[name=label]')");
      const carFields = await evaluate("Object.fromEntries(['label','driverName','passengerSeats'].map(name => [name, document.querySelector('dialog [name=' + name + ']').id]))");
      await submit({ [carFields.label]: 'Кола на клуба', [carFields.driverName]: 'Родител Тестов', [carFields.passengerSeats]: '2' });
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.planning-card')?.textContent.includes('Кола на клуба')");
      await click('Разпредели пътници');
      await waitFor("document.querySelector('dialog')?.textContent.includes('Мария Иванова')");
      await click('Добави');
      await waitFor("document.querySelector('dialog')?.textContent.includes('Заети места: 1 / 2')");
      await click('Готово');
      await waitFor("document.querySelector('.planning-names')?.textContent.includes('Мария Иванова')");
      for (const width of [375, 768, 1280, 1536]) {
        window.setContentSize(width, 900);
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Transport overflow at ${width}`);
      }
      await evaluate("[...document.querySelectorAll('.tournament-tabs button')].find(button => button.textContent === 'Документи').click()");
      await waitFor("document.body.textContent.includes('Все още няма документи за събитието.')");
      await click('Качи документ +');
      await waitFor("!!document.querySelector('dialog input[name=title]')");
      const titleId = await evaluate("document.querySelector('dialog input[name=title]').id");
      await fill({ [titleId]: 'Турнирна декларация' });
      await selectFile('dialog input[name=file]', documentSource);
      await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.planning-rows')?.textContent.includes('Турнирна декларация')");
      for (const width of [375, 768, 1280, 1536]) {
        window.setContentSize(width, 900);
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Event documents overflow at ${width}`);
      }
      await evaluate("document.querySelector('[aria-label=Изпити]').click()");
      await waitFor("document.body.textContent.includes('Все още няма изпити.')");
      await click('Създай изпит +');
      await waitFor("!!document.querySelector('dialog input[name=examDate]')");
      const examFields = await evaluate("Object.fromEntries(['title','examDate','location'].map(name => [name, document.querySelector('dialog [name=' + name + ']').id]))");
      await submit({ [examFields.title]: 'Нов локален изпит', [examFields.examDate]: new Date().toISOString().slice(0, 10), [examFields.location]: 'Dojo' });
      await waitFor("document.body.textContent.includes('Все още няма участници. Добави член и степен за защита.')");
      await click('Добави участник +');
      await waitFor("!!document.querySelector('dialog [role=combobox]')");
      await evaluate("document.querySelector('dialog [role=combobox]').click()");
      await waitFor("[...document.querySelectorAll('[role=option]')].some(option => option.textContent.trim() === 'Мария Иванова')");
      await evaluate("[...document.querySelectorAll('[role=option]')].find(option => option.textContent.trim() === 'Мария Иванова').click()");
      await evaluate("document.querySelectorAll('dialog [role=combobox]')[1].click()");
      await waitFor("!!document.querySelector('[role=option][data-value=ORANGE_8]')");
      await evaluate("document.querySelector('[role=option][data-value=ORANGE_8]').click()");
      const fees = await evaluate("Object.fromEntries(['examFee','beltPrice'].map(name => [name, document.querySelector('dialog [name=' + name + ']').id]))");
      await submit({ [fees.examFee]: '20', [fees.beltPrice]: '10' });
      await waitFor("[...document.querySelectorAll('dialog button')].some(button => button.textContent.trim() === 'Запази участника')");
      await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('[aria-label=\"Участници в изпита\"]')?.textContent.includes('Мария Иванова')");
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Плащания').click()");
      await waitFor("!!document.querySelector('.exam-fee-control')");
      await evaluate("document.querySelector('.exam-fee-control').click()");
      await waitFor("document.querySelector('.exam-fee-control')?.getAttribute('data-paid') === 'true'");
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Резултати').click()");
      await waitFor("!!document.querySelector('.exam-outcome-picker [data-outcome=PASSED]')");
      await evaluate("document.querySelector('.exam-outcome-picker [data-outcome=PASSED]').click()");
      await click('Приключи изпита');
      await waitFor("!!document.querySelector('dialog[open]')");
      await click('Потвърди резултатите');
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.exam-result-row [data-outcome=PASSED]') !== null");
      for (const width of [375, 768, 1280, 1536]) {
        window.setContentSize(width, 900);
        await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Exam results overflow at ${width}`);
      }
      await evaluate("document.querySelector('[aria-label=Лагери]').click()");
      await waitFor("document.body.textContent.includes('Все още няма лагери.')");
      await click('Създай лагер +');
      await waitFor("!!document.querySelector('dialog input[name=startDate]')");
      const campFields = await evaluate("Object.fromEntries(['title','startDate','endDate','location','campFee'].map(name => [name, document.querySelector('dialog [name=' + name + ']').id]))");
      const campEnd = new Date(); campEnd.setDate(campEnd.getDate() + 5);
      await submit({ [campFields.title]: 'Нов локален лагер', [campFields.startDate]: new Date().toISOString().slice(0, 10), [campFields.endDate]: campEnd.toISOString().slice(0, 10), [campFields.location]: 'Dojo', [campFields.campFee]: '200' });
      await waitFor("document.body.textContent.includes('Все още няма участници. Добави първия член.')");
      await click('Добави участник +');
      await waitFor("!!document.querySelector('dialog [role=combobox]')");
      await evaluate("document.querySelector('dialog [role=combobox]').click()");
      await waitFor("[...document.querySelectorAll('[role=option]')].some(option => option.textContent.trim() === 'Мария Иванова')");
      await evaluate("[...document.querySelectorAll('[role=option]')].find(option => option.textContent.trim() === 'Мария Иванова').click()");
      await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.camper-entry')?.textContent.includes('Мария Иванова')");
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Стаи').click()");
      await click('Добави стая +');
      await waitFor("!!document.querySelector('dialog input[name=capacity]')");
      const roomFields = await evaluate("Object.fromEntries(['name','capacity'].map(name => [name, document.querySelector('dialog [name=' + name + ']').id]))");
      await submit({ [roomFields.name]: 'Стая на клуба', [roomFields.capacity]: '2' });
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.planning-card')?.textContent.includes('Стая на клуба')");
      await click('Настани участници');
      await waitFor("document.querySelector('dialog')?.textContent.includes('Мария Иванова')");
      await click('Добави');
      await waitFor("document.querySelector('dialog')?.textContent.includes('Заети места: 1 / 2')");
      await click('Готово');
      for (const width of [375, 768, 1280, 1536]) {
        window.setContentSize(width, 900); await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Camp rooms overflow at ${width}`);
      }
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Плащания').click()");
      await click('Отбележи като платено');
      await waitFor("document.querySelector('.camp-payment-progress')?.textContent.includes('1 от 1 платили')");
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Транспорт').click()");
      await waitFor("document.body.textContent.includes('Все още няма уговорени коли.')");
      await click('Добави кола +');
      await waitFor("!!document.querySelector('dialog input[name=label]')");
      const campCarFields = await evaluate("Object.fromEntries(['label','driverName','passengerSeats'].map(name => [name, document.querySelector('dialog [name=' + name + ']').id]))");
      await submit({ [campCarFields.label]: 'Кола за лагера', [campCarFields.driverName]: 'Родител Тестов', [campCarFields.passengerSeats]: '2' });
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.planning-card')?.textContent.includes('Кола за лагера')");
      await click('Разпредели пътници');
      await waitFor("document.querySelector('dialog')?.textContent.includes('Мария Иванова')");
      await click('Добави');
      await waitFor("document.querySelector('dialog')?.textContent.includes('Заети места: 1 / 2')");
      await click('Готово');
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Документи').click()");
      await waitFor("document.body.textContent.includes('Все още няма документи за събитието.')");
      await click('Качи документ +');
      await waitFor("!!document.querySelector('dialog input[name=title]')");
      const campDocumentTitle = await evaluate("document.querySelector('dialog input[name=title]').id");
      await fill({ [campDocumentTitle]: 'Лагерна декларация' }); await selectFile('dialog input[name=file]', documentSource); await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.planning-rows')?.textContent.includes('Лагерна декларация')");
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Участници').click()");
      await waitFor("document.querySelector('.camper-entry')?.textContent.includes('Стая на клуба') && document.querySelector('.camper-entry')?.textContent.includes('Кола за лагера')");
      await evaluate("document.querySelector('.camper-entry').click()");
      await waitFor("document.querySelector('dialog')?.textContent.includes('Лагерна декларация')");
      await evaluate("document.querySelector('.modal-dismiss').click()");
      await evaluate("[...document.querySelectorAll('.planning-tabs button')].find(button => button.textContent === 'Изпит').click()");
      await click('Създай изпит +');
      await waitFor("!!document.querySelector('dialog input[name=examDate]')");
      await submit({});
      await waitFor("!document.querySelector('dialog[open]') && document.querySelector('.camp-exam-link-card')?.textContent.includes('Изпит · Нов локален лагер')");
      await evaluate("document.querySelector('.camp-exam-link-card button').click()");
      await waitFor("document.querySelector('.planning-header')?.textContent.includes('Изпит · Нов локален лагер')");
      await evaluate("document.querySelector('[aria-label=\"Отвори настройките\"]').click()");
      await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent === 'Избери папка за архиви' && !button.disabled)");
      await click('Избери папка за архиви');
      await waitFor("document.querySelector('.local-backup-folder')?.textContent.includes('automatic-archives') && document.body.textContent.includes('Последен автоматичен архив:')");
      const automaticFiles = (await fs.readdir(automaticFolder)).filter(file => file.endsWith('.kclocal'));
      assert.equal(automaticFiles.length, 1);
      const { localBackend } = require('../electron/local-backend.cjs');
      const autoRestore = localBackend(backendOptions(path.join(root, 'automatic-restored')));
      try {
        await autoRestore.request('restore', { file: path.join(automaticFolder, automaticFiles[0]), recoveryKey: (await fs.readFile(key, 'utf8')).trim() });
        await autoRestore.request('login', { username: 'sensei', password: 'test-local-password-123' });
        const camps = await autoRestore.request('camps', { operation: 'list' });
        assert.ok(camps.some(camp => camp.title === 'Нов локален лагер'));
        const documents = await autoRestore.request('documents', { operation: 'list' });
        assert.ok(documents.some(document => document.title === 'Лагерна декларация'));
      } finally { await autoRestore.stop(); }
      for (const width of [375, 768, 1280, 1536]) {
        window.setContentSize(width, 900); await new Promise(resolve => setTimeout(resolve, 100));
        assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'), `Automatic backup settings overflow at ${width}`);
        if (process.argv.includes('--capture-settings') && [375, 1280].includes(width)) {
          await evaluate("document.querySelector('.local-backup-settings').scrollIntoView({block: 'start'})");
          await new Promise(resolve => setTimeout(resolve, 100));
          const screenshot = await window.webContents.capturePage(undefined, { stayHidden: true });
          const destination = path.join(root, `backup-settings-${width}.png`);
          await fs.writeFile(destination, screenshot.toPNG()); console.log('PREVIEW ' + destination);
        }
      }
      await waitFor("[...document.querySelectorAll('button')].some(button => button.textContent === 'Създай архив' && !button.disabled)");
      await click('Създай архив');
      await waitFor("document.body.textContent.includes('Архивът е създаден.')");
      assert.ok((await fs.stat(archive)).size > 0);
      await evaluate("document.querySelector('[aria-label=Изход]').click()");
      await waitFor("document.querySelector('h1')?.textContent === 'Вход в клуба'");
      await submit({ ...credentials, 'local-password': 'wrong-password' });
      await waitFor("!!document.querySelector('[role=alert]')");
      await submit(credentials);
      await waitFor("document.querySelector('.roster-list')?.textContent.includes('Мария Иванова')");
      await waitFor("document.querySelector('.roster-list img')?.naturalWidth === 2");
      await evaluate("document.querySelector('[aria-label=Плащания]').click()");
      await waitFor("document.querySelector('.soft-badge')?.textContent.includes('Платени: 1 / Общо: 1')");
      console.log('PASS original Dojo UI: members, files, payments, training, tournaments, belt exams, camps, automatic archive/recovery, backup and relogin.');
      app.quit();
    } catch (error) { console.error(error.message); app.exit(1); }
  });
});

setTimeout(() => { console.error('Local UI check timed out'); app.exit(1); }, 90000).unref();
require('../electron/local-main.cjs');
