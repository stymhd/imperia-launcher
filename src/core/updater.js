// Automatische Updates des Imperia Launchers (inkl. Imperia-Mod, Ressourcenpaket, Regelwerk, Handbuch, Mod-Liste).
// Quelle: https://panel.stymhd.de/launcher/ (latest.yml + Setup-Exe; nur geänderte Blöcke werden geladen).
// Die portable Version kann sich nicht selbst ersetzen – dort gibt es einen Hinweis mit Download-Link.
'use strict';
const { app, ipcMain, shell } = require('electron');

const FEED = 'https://panel.stymhd.de/launcher/';
const PORTABLE = !!process.env.PORTABLE_EXECUTABLE_DIR;
let notify = () => {};
let busy = () => false;
let last = null;
let installTimer = null;

function newer(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}

function emit(info) { last = info; notify(info); }

/** Fertig geladenes Update sofort einspielen (Launcher startet neu) – nur wenn gerade kein Spiel läuft. */
function autoInstall() {
  if (last?.state !== 'ready' || busy() || installTimer) return;
  emit({ ...last, state: 'installing' });
  installTimer = setTimeout(() => { installTimer = null; if (busy()) { emit({ ...last, state: 'ready' }); return; } require('electron-updater').autoUpdater.quitAndInstall(true, true); }, 2500);
}

/** Vom Hauptprozess, sobald das Spiel beendet wurde: wartendes Update jetzt einspielen. */
function gameEnded() { if (last?.state === 'ready') autoInstall(); }

async function checkPortable() {
  try {
    const r = await fetch(`${FEED}launcher.json?t=${Date.now()}`);
    if (!r.ok) return;
    const j = await r.json();
    if (newer(j.version, app.getVersion())) emit({ state: 'portable', version: j.version, url: j.portable });
  } catch { /* offline */ }
}

function start(opts) {
  notify = opts.notify || notify;
  busy = opts.busy || busy;
  ipcMain.handle('update-state', () => last);
  ipcMain.handle('update-install', () => {
    if (last?.state === 'portable' && last.url) { shell.openExternal(last.url); return true; }
    if (last?.state === 'ready') { require('electron-updater').autoUpdater.quitAndInstall(true, true); return true; }
    return false;
  });
  if (!app.isPackaged) return;
  if (PORTABLE) {
    checkPortable();
    setInterval(checkPortable, 3 * 60 * 1000);
    return;
  }
  const { autoUpdater } = require('electron-updater');
  // Protokoll in .imperia/logs/updater.log (Fehlersuche, falls kein Update erscheint)
  const fs = require('fs'), path = require('path'), P = require('./paths');
  const logFile = path.join(P.logs, 'updater.log');
  const write = (lvl) => (...a) => { try { fs.mkdirSync(P.logs, { recursive: true }); fs.appendFileSync(logFile, `${new Date().toISOString()} ${lvl} ${a.join(' ')}\n`); } catch { /* egal */ } };
  autoUpdater.logger = { info: write('INFO'), warn: write('WARN'), error: write('ERROR'), debug: () => {} };
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.on('update-available', (i) => emit({ state: 'downloading', version: i.version, percent: 0 }));
  autoUpdater.on('download-progress', (p) => last && emit({ ...last, state: 'downloading', percent: Math.round(p.percent) }));
  autoUpdater.on('update-downloaded', (i) => { emit({ state: 'ready', version: i.version }); autoInstall(); }); // sofort installieren (nicht während des Spiels)
  autoUpdater.on('error', (e) => write('ERROR')(e?.message || e)); // offline o. Ä. – nächster Versuch später
  const check = () => { if (last?.state !== 'ready') autoUpdater.checkForUpdates().catch(() => {}); };
  setTimeout(check, 800); // gleich beim Öffnen prüfen
  setTimeout(check, 30 * 1000); // zweiter Versuch, falls der erste (z. B. beim Hochfahren ohne Netz) scheitert
  setInterval(check, 3 * 60 * 1000);
}

/** Kleines Fenster „Launcher wird aktualisiert“ mit Fortschritt (sonst wirkt es, als starte der Launcher nicht). */
function updateWindow() {
  const { BrowserWindow } = require('electron');
  const path = require('path');
  const win = new BrowserWindow({
    width: 480, height: 190, frame: false, transparent: true, resizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: false, show: false, title: 'Imperia Launcher – Update', backgroundColor: '#00000000',
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'update.html'));
  win.once('ready-to-show', () => win.show());
  const set = (pct, text, version) => {
    if (win.isDestroyed()) return;
    win.webContents.executeJavaScript(`window.set && window.set(${Number(pct)}, ${JSON.stringify(text || '')}, ${JSON.stringify(version || '')})`).catch(() => {});
  };
  return { win, set };
}

/**
 * Beim Start, bevor sich das Hauptfenster öffnet: nach einem Update suchen (höchstens 5 s, unsichtbar). Gibt es eins,
 * erscheint sofort ein kleines Fenster mit Fortschritt; danach installiert der Setup (mit eigener Anzeige) und der
 * Launcher startet in der neuen Version. Rückgabe true = es wird installiert (Hauptfenster nicht öffnen).
 */
async function preflight() {
  if (!app.isPackaged || PORTABLE) return false;
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = false; // erst prüfen, dann gezielt laden
  const timeout = (ms) => new Promise((r) => setTimeout(() => r(null), ms));
  let ui = null;
  try {
    const res = await Promise.race([autoUpdater.checkForUpdates(), timeout(5000)]);
    const v = res && res.updateInfo && res.updateInfo.version;
    if (!v || !newer(v, app.getVersion())) { autoUpdater.autoDownload = true; return false; }
    ui = updateWindow();
    ui.set(-1, `Version ${v} wird geladen …`, v);
    const onProgress = (p) => ui.set(Math.round(p.percent), `Version ${v} wird geladen …`, v);
    autoUpdater.on('download-progress', onProgress);
    const done = await Promise.race([autoUpdater.downloadUpdate().then(() => true), timeout(120000)]);
    autoUpdater.removeListener('download-progress', onProgress);
    if (!done) { // sehr langsames Netz: Launcher erst mal öffnen, das Update läuft im Hintergrund weiter
      autoUpdater.autoDownload = true;
      setTimeout(() => { if (!ui.win.isDestroyed()) ui.win.close(); }, 1500); // erst wenn das Hauptfenster offen ist (sonst beendet sich die App)
      return false;
    }
    ui.set(100, 'Wird installiert – der Launcher startet gleich neu …', v);
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 900); // still installieren (kein Installationsfenster)
    return true;
  } catch {
    autoUpdater.autoDownload = true;
    if (ui) setTimeout(() => { if (!ui.win.isDestroyed()) ui.win.close(); }, 1500);
    return false;
  }
}
module.exports = { start, gameEnded, preflight };
