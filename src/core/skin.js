// Skins: Bibliothek (eigene + aus dem offiziellen Minecraft Launcher) und Upload über die Minecraft-Services-API.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { PNG } = require('pngjs');
const P = require('./paths');
const { fetchJson, fetchRetry } = require('./net');

const API = 'https://api.minecraftservices.com/minecraft/profile';
const auth = (acc) => ({ Authorization: `Bearer ${acc.accessToken}` });
const LIB_FILE = () => path.join(P.skins, 'library.json');
const toDataUrl = (buf) => `data:image/png;base64,${buf.toString('base64')}`;

function officialLauncherFile() {
  const base = process.platform === 'win32' ? path.join(process.env.APPDATA || '', '.minecraft')
    : process.platform === 'darwin' ? path.join(os.homedir(), 'Library', 'Application Support', 'minecraft')
      : path.join(os.homedir(), '.minecraft');
  return path.join(base, 'launcher_custom_skins.json');
}

function decode(buf) {
  let png;
  try { png = PNG.sync.read(buf); } catch { throw new Error('Die Datei ist kein gültiges PNG.'); }
  if (png.width !== 64 || (png.height !== 64 && png.height !== 32)) throw new Error('Skins müssen 64×64 oder 64×32 Pixel groß sein.');
  return png;
}

// Fingerabdruck aus Gesicht + Oberkörper (bleibt gleich, auch wenn Mojang das PNG neu kodiert)
function fingerprint(buf) {
  try {
    const png = decode(buf);
    const h = crypto.createHash('sha1');
    for (const [x0, y0, w, hh] of [[8, 8, 8, 8], [20, 20, 8, 12]])
      for (let y = y0; y < y0 + hh; y++) for (let x = x0; x < x0 + w; x++) {
        const i = (y * 64 + x) * 4;
        h.update(Buffer.from([png.data[i], png.data[i + 1], png.data[i + 2]]));
      }
    return h.digest('hex');
  } catch { return null; }
}

// ---------------- Bibliothek
function readOwn() { try { return JSON.parse(fs.readFileSync(LIB_FILE(), 'utf8')); } catch { return []; } }
function writeOwn(list) { fs.mkdirSync(P.skins, { recursive: true }); fs.writeFileSync(LIB_FILE(), JSON.stringify(list, null, 2)); }

// Skins aus dem offiziellen Minecraft Launcher werden nicht in dessen Datei gelöscht, sondern hier ausgeblendet
const hiddenFile = () => path.join(P.BASE, 'skins-hidden.json');
function hidden() { try { return new Set(JSON.parse(fs.readFileSync(hiddenFile(), 'utf8'))); } catch { return new Set(); } }

function library() {
  const out = [];
  const hide = hidden();
  for (const s of readOwn()) {
    try { const buf = fs.readFileSync(path.join(P.skins, s.file)); out.push({ id: s.id, name: s.name, slim: !!s.slim, source: 'Imperia', own: true, dataUrl: toDataUrl(buf), fp: fingerprint(buf) }); }
    catch { /* Datei fehlt */ }
  }
  try {
    const j = JSON.parse(fs.readFileSync(officialLauncherFile(), 'utf8'));
    const entries = Object.entries(j.customSkins || {}).sort((a, b) => String(b[1].updated || '').localeCompare(String(a[1].updated || '')));
    for (const [key, s] of entries) {
      if (hide.has(`mc:${key}`)) continue;
      const m = /^data:image\/png;base64,(.+)$/.exec(s.skinImage || '');
      if (!m) continue;
      const buf = Buffer.from(m[1], 'base64');
      out.push({ id: `mc:${key}`, name: s.name || 'Skin', slim: !!s.slim, source: 'Minecraft Launcher', own: false, removable: true, dataUrl: s.skinImage, fp: fingerprint(buf) });
    }
  } catch { /* kein offizieller Launcher installiert */ }
  return out;
}

function skinBuffer(id) {
  if (id.startsWith('mc:')) {
    const j = JSON.parse(fs.readFileSync(officialLauncherFile(), 'utf8'));
    const s = (j.customSkins || {})[id.slice(3)];
    if (!s) throw new Error('Skin nicht gefunden.');
    return Buffer.from(s.skinImage.split(',')[1], 'base64');
  }
  const s = readOwn().find((x) => x.id === id);
  if (!s) throw new Error('Skin nicht gefunden.');
  return fs.readFileSync(path.join(P.skins, s.file));
}

function addToLibrary(file, name, slim) {
  const buf = fs.readFileSync(file);
  decode(buf);
  const id = `own_${Date.now().toString(36)}`;
  fs.mkdirSync(P.skins, { recursive: true });
  fs.writeFileSync(path.join(P.skins, `${id}.png`), buf);
  const list = readOwn();
  list.unshift({ id, name: name || path.basename(file, '.png'), slim: !!slim, file: `${id}.png` });
  writeOwn(list);
  return id;
}

function removeFromLibrary(id) {
  if (id.startsWith('mc:')) {
    const h = hidden(); h.add(id);
    fs.mkdirSync(P.BASE, { recursive: true });
    fs.writeFileSync(hiddenFile(), JSON.stringify([...h]));
    return;
  }
  const list = readOwn();
  const s = list.find((x) => x.id === id);
  if (!s) return;
  fs.rmSync(path.join(P.skins, s.file), { force: true });
  writeOwn(list.filter((x) => x.id !== id));
}

function updateOwn(id, patch) {
  const list = readOwn();
  const s = list.find((x) => x.id === id);
  if (s) { Object.assign(s, patch); writeOwn(list); }
}

// ---------------- Konto
async function activeSkin(acc) {
  const profile = await fetchJson(API, { headers: auth(acc) });
  const skin = (profile.skins || []).find((s) => s.state === 'ACTIVE');
  if (!skin) return null;
  const res = await fetchRetry(skin.url.replace(/^http:/, 'https:'));
  const buf = Buffer.from(await res.arrayBuffer());
  return { variant: (skin.variant || 'CLASSIC').toLowerCase(), url: skin.url, dataUrl: toDataUrl(buf), fp: fingerprint(buf) };
}

// Upload als selbst gebautes multipart/form-data (zuverlässiger als FormData im Hauptprozess)
async function upload(acc, buf, variant) {
  decode(buf);
  const v = variant === 'slim' ? 'slim' : 'classic';
  const boundary = `----Imperia${crypto.randomBytes(12).toString('hex')}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="variant"\r\n\r\n${v}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="skin.png"\r\nContent-Type: image/png\r\n\r\n`),
    buf,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const res = await fetchRetry(`${API}/skins`, {
    method: 'POST',
    headers: { ...auth(acc), 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Content-Length': String(body.length) },
    body,
  });
  if (res.status === 401) throw new Error('Sitzung abgelaufen – bitte neu anmelden.');
  if (res.status === 429) throw new Error('Zu viele Skin-Änderungen – bitte kurz warten.');
  if (!res.ok) throw new Error(`Skin-Upload fehlgeschlagen (HTTP ${res.status}).`);

  // Prüfen, ob Mojang den Skin wirklich übernommen hat
  const want = fingerprint(buf);
  for (let i = 0; i < 4; i++) {
    const now = await activeSkin(acc);
    if (now && (!want || now.fp === want) && now.variant === v) return now;
    await new Promise((r) => setTimeout(r, 1200));
  }
  throw new Error('Mojang hat den Skin noch nicht übernommen – bitte gleich noch einmal versuchen.');
}

async function reset(acc) {
  const res = await fetchRetry(`${API}/skins/active`, { method: 'DELETE', headers: auth(acc) });
  if (!res.ok) throw new Error(`Zurücksetzen fehlgeschlagen (HTTP ${res.status}).`);
  return activeSkin(acc);
}

const preview = (file) => { const buf = fs.readFileSync(file); decode(buf); return toDataUrl(buf); };

module.exports = { activeSkin, upload, reset, preview, library, skinBuffer, addToLibrary, removeFromLibrary, updateOwn };
