const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

async function sourceSettings(file) {
  const settings = {};
  for (const line of (await fs.readFile(file, 'utf8')).split(/\r?\n/)) {
    const match = /^\s*([A-Z_][A-Z_0-9]*)=(.*)$/.exec(line);
    if (match) { let value = match[2].trim(); if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1); settings[match[1]] = value; }
  }
  return { jdbcUrl: settings.SPRING_DATASOURCE_URL || 'jdbc:postgresql://localhost:5432/' + (settings.DB_NAME || 'karateclub'),
    dbUsername: settings.DB_USERNAME, dbPassword: settings.DB_PASSWORD,
    minioEndpoint: settings.MINIO_ENDPOINT, minioAccessKey: settings.MINIO_ACCESS_KEY, minioSecretKey: settings.MINIO_SECRET_KEY };
}
function exportLegacy(input, { java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin/java.exe') : 'java', jar = path.resolve(__dirname, '../../backend/target/manager-1.0.0-SNAPSHOT.jar') } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(java, ['-jar', jar, path.join(path.dirname(input.destination), '.migration-cli-unused')], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    const id = randomUUID(); let settled = false, diagnostic = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('Legacy export timed out; source data was not changed.')); }, 10 * 60 * 1000);
    child.stderr.on('data', chunk => { for (const line of chunk.toString().split(/\r?\n/)) if (/^(Migration projection|Local operation failed|Local SQL error code)/.test(line)) diagnostic = line; });
    const lines = createInterface({ input: child.stdout });
    lines.on('line', line => {
      try {
        if (line.length > 16 * 1024 * 1024) throw new Error('Migration response exceeds limit');
        const reply = JSON.parse(line); if (reply.id !== id) return;
        settled = true; clearTimeout(timer); child.stdin.end();
        // The dedicated export worker owns no live requests after its reply.
        // Some S3 HTTP pools retain non-daemon threads after stdin reaches EOF.
        const stopTimer = setTimeout(() => child.kill(), 1000);
        stopTimer.unref(); child.once('close', () => clearTimeout(stopTimer));
        if (reply.ok) resolve(reply.result); else reject(new Error('Legacy conversion failed. ' + diagnostic));
      } catch (error) { clearTimeout(timer); child.kill(); reject(error); }
    });
    child.on('error', () => { clearTimeout(timer); reject(new Error('Migration backend could not start')); });
    child.on('close', () => { clearTimeout(timer); lines.close(); if (!settled) reject(new Error('Migration backend exited. ' + diagnostic)); });
    child.stdin.on('error', () => { clearTimeout(timer); child.kill(); reject(new Error('Migration input pipe closed')); });
    child.stdin.write(JSON.stringify({ id, action: 'legacy-export', input }) + '\n');
  });
}
module.exports = { sourceSettings, exportLegacy };
