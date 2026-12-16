const { contextBridge, ipcRenderer, webUtils } = require('electron');

async function invoke(channel, ...args) {
  try { return await ipcRenderer.invoke(channel, ...args); }
  catch (error) {
    throw new Error(String(error.message).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''));
  }
}

contextBridge.exposeInMainWorld('localDojo', {
  status: () => invoke('dojo:status'),
  onboard: profile => invoke('dojo:onboard', profile),
  login: profile => invoke('dojo:login', profile),
  changePassword: input => invoke('dojo:password-change', input),
  resetPassword: input => invoke('dojo:password-reset', input),
  lock: () => invoke('dojo:lock'),
  saveRecoveryKey: () => invoke('dojo:save-key'),
  backup: () => invoke('dojo:backup'),
  updateStatus: () => invoke('dojo:update-status'),
  checkUpdate: () => invoke('dojo:update-check'),
  downloadUpdate: () => invoke('dojo:update-download'),
  installUpdate: () => invoke('dojo:update-install'),
  backupStatus: () => invoke('dojo:backup-status'),
  chooseBackupFolder: () => invoke('dojo:backup-folder'),
  disableAutomaticBackups: () => invoke('dojo:backup-disable'),
  restore: () => invoke('dojo:restore'),
  memberProfile: input => invoke('dojo:member-profile', input),
  memberPhoto: id => invoke('dojo:member-photo', id),
  payments: input => invoke('dojo:payments', input),
  training: input => invoke('dojo:training', input),
  tournaments: input => invoke('dojo:tournaments', input),
  exams: input => invoke('dojo:exams', input),
  camps: input => invoke('dojo:camps', input),
  uploadTournamentPhoto: (id, file) => invoke('dojo:tournaments', { id, operation: 'photo-upload', file: webUtils.getPathForFile(file) }),
  documents: input => invoke('dojo:documents', input),
  uploadDocument: (input, file) => invoke('dojo:documents', { ...input, operation: 'upload', file: webUtils.getPathForFile(file) }),
  downloadDocument: input => invoke('dojo:document-download', input),
  saveMemberPhoto: (id, file) => invoke('dojo:member-photo-save', { id, file: webUtils.getPathForFile(file) }),
});
