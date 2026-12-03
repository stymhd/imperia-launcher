// Lädt die offizielle Mojang-Java-Laufzeit passend zur Minecraft-Version.
'use strict';
const fs = require('fs');
const path = require('path');
const P = require('./paths');
const { fetchJson, download, pool } = require('./net');

const RUNTIME_INDEX = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json';

function platformKey() {
  const a = process.arch;
  if (process.platform === 'win32') return a === 'arm64' ? 'windows-arm64' : a === 'ia32' ? 'windows-x86' : 'windows-x64';
  if (process.platform === 'darwin') return a === 'arm64' ? 'mac-os-arm64' : 'mac-os';
  return a === 'ia32' ? 'linux-i386' : 'linux';
}

function javaBinary(dir) {
  if (process.platform === 'win32') return path.join(dir, 'bin', 'javaw.exe');
  if (process.platform === 'darwin') return path.join(dir, 'jre.bundle', 'Contents', 'Home', 'bin', 'java');
  return path.join(dir, 'bin', 'java');
}

async function ensureJava(component, onProgress) {
  const dir = path.join(P.runtime, component);
  const marker = path.join(dir, '.imperia-ok');
  const index = await fetchJson(RUNTIME_INDEX);
  const entry = index[platformKey()]?.[component]?.[0];
  if (!entry) throw new Error(`Keine Java-Laufzeit "${component}" für ${platformKey()} verfügbar.`);
  const versionName = entry.version.name;
  try {
    if (fs.readFileSync(marker, 'utf8') === versionName && fs.existsSync(javaBinary(dir))) return javaBinary(dir);
  } catch { /* noch nicht installiert */ }

  const manifest = await fetchJson(entry.manifest.url);
  const files = Object.entries(manifest.files);
  for (const [rel, f] of files) if (f.type === 'directory') fs.mkdirSync(path.join(dir, rel), { recursive: true });
  const toLoad = files.filter(([, f]) => f.type === 'file');
  await pool(toLoad, 16, async ([rel, f]) => {
    const dest = path.join(dir, rel);
    await download(f.downloads.raw.url, dest, { sha1: f.downloads.raw.sha1, size: f.downloads.raw.size, quick: true });
    if (f.executable && process.platform !== 'win32') fs.chmodSync(dest, 0o755);
  }, (d, t) => onProgress && onProgress(d / t, `Java ${versionName} wird geladen (${d}/${t})`));
  if (process.platform !== 'win32')
    for (const [rel, f] of files)
      if (f.type === 'link') { try { fs.symlinkSync(f.target, path.join(dir, rel)); } catch { /* existiert */ } }
  fs.writeFileSync(marker, versionName);
  return javaBinary(dir);
}

module.exports = { ensureJava };
