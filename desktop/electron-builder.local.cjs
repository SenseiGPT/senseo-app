const { nativeFeed } = require('./electron/local-updates.cjs');
const feed = nativeFeed(process.env.DOJO_UPDATE_URL || 'https://github.com/SenseiGPT/senseo-app/releases/latest/download');
module.exports = {
  appId: 'bg.karateclub.dojo.local.preview',
  productName: 'Dojo Local Preview',
  directories: { output: 'release/standalone-preview' },
  extraMetadata: { name: 'dojo-local-preview', version: process.env.DOJO_APP_VERSION || require('./package.json').version, main: 'electron/local-main.cjs', localUpdateFeedUrl: feed },
  files: ['dist/**/*', 'electron/local-*.cjs', 'electron/renderer.cjs', '!electron/**/*.test.cjs', 'package.json'],
  extraResources: [{ from: '.native-runtime/local', to: 'local', filter: ['**/*'] }],
  asar: true,
  win: { icon: 'build/icon.ico', target: [{ target: 'nsis', arch: ['x64'] }] },
  nsis: { oneClick: false, perMachine: false, allowToChangeInstallationDirectory: true, createDesktopShortcut: true, deleteAppDataOnUninstall: false },
  artifactName: 'Dojo-Local-Preview-Setup-${version}-${arch}.${ext}',
  publish: [{ provider: 'generic', url: feed }],
};
