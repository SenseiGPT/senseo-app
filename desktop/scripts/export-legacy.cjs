const fs = require('node:fs/promises');
const path = require('node:path');
const { exportLegacy, sourceSettings } = require('./legacy-export-client.cjs');

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) { raw += chunk; if (raw.length > 65536) throw new Error('Migration settings exceed limit'); }
  const input = JSON.parse(raw);
  for (const field of ['sourceEnv', 'destination', 'recoveryKeyPath']) if (!path.isAbsolute(input[field] || '')) throw new Error('Use absolute paths for migration files');
  if (path.dirname(input.destination).toLowerCase() === path.dirname(input.recoveryKeyPath).toLowerCase()) throw new Error('Save the recovery key in a separate directory from the archive');
  const reportPath = input.destination + '.report.json';
  for (const file of [input.destination, input.recoveryKeyPath, reportPath]) {
    try { await fs.lstat(file); throw new Error('Migration destination already exists'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  await fs.mkdir(path.dirname(input.recoveryKeyPath), { recursive: true });
  const keyFile = await fs.open(input.recoveryKeyPath, 'wx', 0o600);
  let keyWritten = false;
  try {
    const source = await sourceSettings(input.sourceEnv);
    const result = await exportLegacy({ ...source, schema: input.schema, ownerId: input.ownerId, coachId: input.coachId,
      username: input.username, password: input.password, destination: input.destination });
    await keyFile.writeFile(result.recoveryKey + '\n'); await keyFile.sync(); keyWritten = true;
    await fs.writeFile(reportPath, JSON.stringify(result.report, null, 2), { flag: 'wx' });
    console.log(JSON.stringify({ archive: input.destination, recoveryKeyFile: input.recoveryKeyPath, report: reportPath,
      sourceCounts: result.report.sourceCounts, coachIdentityRebound: result.report.coachIdentityRebound }, null, 2));
  } finally {
    await keyFile.close(); if (!keyWritten) await fs.rm(input.recoveryKeyPath, { force: true });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
