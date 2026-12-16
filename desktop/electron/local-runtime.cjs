const path = require('node:path');

function localRuntimePaths({ packaged, resourcesPath, javaHome }) {
  if (packaged) return {
    java: path.join(resourcesPath, 'local', 'java', 'bin', 'java.exe'),
    jar: path.join(resourcesPath, 'local', 'manager.jar'),
  };
  return {
    java: javaHome ? path.join(javaHome, 'bin', 'java.exe') : 'java',
    jar: path.resolve(__dirname, '../../backend/target/manager-1.0.0-SNAPSHOT.jar'),
  };
}
module.exports = { localRuntimePaths };
