const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { localRuntimePaths } = require('./local-runtime.cjs');

test('packaged local runtime uses bundled Java and backend regardless of JAVA_HOME', () => {
  const resourcesPath = path.resolve('test-resources');
  const runtime = localRuntimePaths({ packaged: true, resourcesPath, javaHome: path.resolve('incorrect-jdk') });
  assert.equal(runtime.java, path.join(resourcesPath, 'local/java/bin/java.exe'));
  assert.equal(runtime.jar, path.join(resourcesPath, 'local/manager.jar'));
});

test('native distribution retains app data and separates its identity from the Docker edition', () => {
  const native = require('../electron-builder.local.cjs');
  assert.equal(native.appId, 'bg.karateclub.dojo.local.preview');
  assert.equal(native.productName, 'Dojo Local Preview');
  assert.equal(native.extraMetadata.main, 'electron/local-main.cjs');
  assert.equal(native.nsis.deleteAppDataOnUninstall, false);
  assert.equal(native.publish[0].provider, 'generic');
  assert.equal(native.publish[0].url, 'https://github.com/SenseiGPT/senseo-app/releases/latest/download/');
  assert.ok(native.files.includes('electron/local-*.cjs'));
  assert.ok(!native.extraResources.some(resource => resource.to === 'deployment'));
});
