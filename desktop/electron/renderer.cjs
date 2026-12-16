const path = require('node:path');

const APP_URL = 'karate-app://desktop/index.html';
function bundlePath(url, directory) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'karate-app:' || parsed.host !== 'desktop') throw new Error('Unknown application origin');
  const pathname = decodeURIComponent(parsed.pathname);
  if (pathname.includes('\\') || pathname.split('/').includes('..')) throw new Error('Invalid application path');
  const file = path.resolve(directory, `.${pathname}`);
  const relative = path.relative(directory, file);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Invalid application path');
  return file;
}
module.exports = { APP_URL, bundlePath };
