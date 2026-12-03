// Microsoft-/Xbox-Anmeldung für Minecraft (Java Edition).
'use strict';
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, safeStorage, session } = require('electron');
const P = require('./paths');
const { fetchJson } = require('./net');

// Öffentliche Client-ID des offiziellen Launchers (Desktop-Redirect). Für eine eigene
// Veröffentlichung kann hier die ID einer eigenen, von Mojang freigeschalteten Azure-App stehen.
const CLIENT_ID = '00000000402b5328';
const REDIRECT = 'https://login.live.com/oauth20_desktop.srf';
const SCOPE = 'service::user.auth.xboxlive.com::MBI_SSL';
// Sitzung des Anmeldefensters: ohne „persist:“ nur im Arbeitsspeicher, Cookies der Microsoft-Seite werden nicht gespeichert
const LOGIN_SESSION = 'imperia-msa';
// Bis Version 1.1.51 lagen diese Cookies im Launcher-Profil – Reste beim Start löschen
app?.whenReady().then(() => fs.rmSync(path.join(app.getPath('userData'), 'Partitions', 'imperia-msa'), { recursive: true, force: true })).catch(() => {});

function interactiveLogin(parent) {
  return new Promise((resolve, reject) => {
    const url = 'https://login.live.com/oauth20_authorize.srf?' + new URLSearchParams({
      client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPE, prompt: 'select_account',
    });
    const win = new BrowserWindow({
      width: 520, height: 680, parent, modal: !!parent, autoHideMenuBar: true, title: 'Mit Microsoft anmelden',
      backgroundColor: '#ffffff', webPreferences: { partition: LOGIN_SESSION, nodeIntegration: false, contextIsolation: true },
    });
    let done = false;
    const check = (target) => {
      if (!target.startsWith(REDIRECT)) return;
      const u = new URL(target);
      const code = u.searchParams.get('code');
      const err = u.searchParams.get('error');
      done = true;
      win.close();
      if (code) resolve(code);
      else reject(new Error(err === 'access_denied' ? 'Anmeldung abgebrochen.' : `Anmeldung fehlgeschlagen (${err || 'unbekannt'}).`));
    };
    win.webContents.on('will-redirect', (_e, u) => check(u));
    win.webContents.on('did-navigate', (_e, u) => check(u));
    win.on('closed', () => {
      session.fromPartition(LOGIN_SESSION).clearStorageData().catch(() => {});
      if (!done) reject(new Error('Anmeldung abgebrochen.'));
    });
    win.loadURL(url);
  });
}

async function msToken(params) {
  return fetchJson('https://login.live.com/oauth20_token.srf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: REDIRECT, scope: SCOPE, ...params }).toString(),
  });
}

async function minecraftFromMs(msAccess) {
  const json = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const xbl = await fetchJson('https://user.auth.xboxlive.com/user/authenticate', {
    method: 'POST', headers: json,
    body: JSON.stringify({ Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: msAccess }, RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT' }),
  });
  let xsts;
  try {
    xsts = await fetchJson('https://xsts.auth.xboxlive.com/xsts/authorize', {
      method: 'POST', headers: json,
      body: JSON.stringify({ Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.Token] }, RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT' }),
    });
  } catch (e) {
    const xerr = (() => { try { return JSON.parse(e.body).XErr; } catch { return null; } })();
    if (xerr === 2148916233) throw new Error('Dieses Microsoft-Konto hat kein Xbox-Profil. Bitte einmal auf minecraft.net anmelden.');
    if (xerr === 2148916238) throw new Error('Kinderkonto: Bitte über eine Familiengruppe freigeben lassen.');
    throw e;
  }
  const uhs = xsts.DisplayClaims.xui[0].uhs;
  const mc = await fetchJson('https://api.minecraftservices.com/authentication/login_with_xbox', {
    method: 'POST', headers: json, body: JSON.stringify({ identityToken: `XBL3.0 x=${uhs};${xsts.Token}` }),
  });
  let profile;
  try {
    profile = await fetchJson('https://api.minecraftservices.com/minecraft/profile', { headers: { Authorization: `Bearer ${mc.access_token}` } });
  } catch (e) {
    if (e.status === 404) throw new Error('Dieses Konto besitzt Minecraft: Java Edition nicht.');
    throw e;
  }
  return {
    name: profile.name,
    uuid: profile.id,
    accessToken: mc.access_token,
    expiresAt: Date.now() + (mc.expires_in - 120) * 1000,
    xuid: '0',
  };
}

// ---- Speicherung (verschlüsselt mit Windows DPAPI über safeStorage)
function save(acc) {
  const data = JSON.stringify(acc);
  const buf = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(data) : Buffer.from(data);
  fs.mkdirSync(P.BASE, { recursive: true });
  fs.writeFileSync(P.accounts, buf);
}
function load() {
  try {
    const buf = fs.readFileSync(P.accounts);
    return JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString());
  } catch { return null; }
}
function logout() { try { fs.unlinkSync(P.accounts); } catch { /* nichts gespeichert */ } }

async function login(parent) {
  const code = await interactiveLogin(parent);
  const ms = await msToken({ code, grant_type: 'authorization_code' });
  const acc = { ...(await minecraftFromMs(ms.access_token)), refreshToken: ms.refresh_token };
  save(acc);
  return acc;
}

// Gibt ein gültiges Konto zurück (erneuert Tokens bei Bedarf)
async function current({ forceRefresh = false } = {}) {
  const acc = load();
  if (!acc) return null;
  if (!forceRefresh && acc.expiresAt > Date.now()) return acc;
  const ms = await msToken({ refresh_token: acc.refreshToken, grant_type: 'refresh_token' });
  const fresh = { ...(await minecraftFromMs(ms.access_token)), refreshToken: ms.refresh_token || acc.refreshToken };
  save(fresh);
  return fresh;
}

/**
 * Bestätigt einem Server, dass hier wirklich dieses Minecraft-Konto sitzt – wie beim Betreten jedes Minecraft-Servers:
 * Das Token geht nur an Mojang. Der Server fragt danach selbst bei Mojang nach und erfährt Name und UUID, nie das Token.
 */
function joinSession(acc, serverId) {
  return fetch('https://sessionserver.mojang.com/session/minecraft/join', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessToken: acc.accessToken, selectedProfile: acc.uuid.replace(/-/g, ''), serverId }),
  });
}

const publicInfo = (acc) => (acc ? { name: acc.name, uuid: acc.uuid } : null);

module.exports = { login, current, logout, load, publicInfo, joinSession };
