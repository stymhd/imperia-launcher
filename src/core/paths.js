'use strict';
const path = require('path');
const os = require('os');

function baseDir() {
  if (process.env.IMPERIA_HOME) return path.resolve(process.env.IMPERIA_HOME);
  if (process.platform === 'win32') return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), '.imperia');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'imperia');
  return path.join(os.homedir(), '.imperia');
}

const BASE = baseDir();
module.exports = {
  BASE,
  versions: path.join(BASE, 'versions'),
  libraries: path.join(BASE, 'libraries'),
  assets: path.join(BASE, 'assets'),
  runtime: path.join(BASE, 'runtime'),
  instance: path.join(BASE, 'instance'),
  natives: path.join(BASE, 'natives'),
  logs: path.join(BASE, 'logs'),
  config: path.join(BASE, 'config.json'),
  accounts: path.join(BASE, 'accounts.dat'),
  skins: path.join(BASE, 'skins'),
  quarantine: path.join(BASE, 'quarantine'), // aussortierte, nicht freigegebene Dateien
};

// Launcher-Verzeichnis im Explorer verstecken (Windows)
module.exports.hideBase = () => {
  if (process.platform !== 'win32') return;
  try { require('child_process').execFile('attrib', ['+h', BASE], { windowsHide: true }, () => {}); } catch { /* egal */ }
};
