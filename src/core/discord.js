// Discord Rich Presence über die lokale IPC-Schnittstelle von Discord.
// Der Name der Discord-Anwendung erscheint als „Spielt <Name>“ – die App heißt daher „Imperia“.
'use strict';
const net = require('net');
const crypto = require('crypto');

// Application-ID der Discord-App „Imperia“ (discord.com/developers → Applications).
// Alternativ „discordClientId“ in %APPDATA%\.imperia\config.json eintragen.
const CLIENT_ID = '1559299993834365031';
const LOGO_ASSET = 'imperia'; // Name des hochgeladenen Rich-Presence-Bildes

const OP_HANDSHAKE = 0, OP_FRAME = 1;

function pipePath(i) {
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${i}`;
  const tmp = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || '/tmp';
  return `${tmp.replace(/\/$/, '')}/discord-ipc-${i}`;
}

function encode(op, data) {
  const json = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(json.length, 4);
  return Buffer.concat([head, json]);
}

class Presence {
  constructor() { this.sock = null; this.ready = false; this.activity = null; this.timer = null; this.id = ''; }

  start(clientId) {
    this.id = String(clientId || process.env.IMPERIA_DISCORD_ID || CLIENT_ID).trim();
    if (!/^\d{15,22}$/.test(this.id)) return;
    this.connect(0);
    this.timer = setInterval(() => { if (!this.sock) this.connect(0); }, 20000);
  }

  connect(i) {
    if (i > 9) return;
    const sock = net.createConnection(pipePath(i));
    sock.once('error', () => { sock.destroy(); if (this.sock === sock) this.sock = null; else this.connect(i + 1); });
    sock.once('connect', () => {
      this.sock = sock;
      sock.write(encode(OP_HANDSHAKE, { v: 1, client_id: this.id }));
    });
    let buf = Buffer.alloc(0);
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8) {
        const len = buf.readInt32LE(4);
        if (buf.length < 8 + len) break;
        let msg = {};
        try { msg = JSON.parse(buf.subarray(8, 8 + len).toString()); } catch { /* ignorieren */ }
        buf = buf.subarray(8 + len);
        if (msg.evt === 'READY') { this.ready = true; this.flush(); }
      }
    });
    sock.on('close', () => { if (this.sock === sock) { this.sock = null; this.ready = false; } });
  }

  set(activity) { this.activity = activity; this.flush(); }

  flush() {
    if (!this.sock || !this.ready) return;
    this.sock.write(encode(OP_FRAME, {
      cmd: 'SET_ACTIVITY', nonce: crypto.randomUUID(),
      args: { pid: process.pid, activity: this.activity },
    }));
  }

  launcher() {
    this.set({
      details: 'Im Imperia Launcher',
      state: 'Ein Wirtschaftsprojekt',
      timestamps: { start: Date.now() },
      assets: { large_image: LOGO_ASSET, large_text: 'Imperia Launcher' },
    });
  }

  ingame(mcVersion) {
    this.set({
      type: 0,
      details: 'Spielt Imperia',
      state: `Minecraft ${mcVersion} · Fabric`,
      timestamps: { start: Date.now() },
      assets: { large_image: LOGO_ASSET, large_text: 'Imperia' },
    });
  }

  stop() { clearInterval(this.timer); if (this.sock) this.sock.destroy(); }
}

module.exports = { Presence, CLIENT_ID };
