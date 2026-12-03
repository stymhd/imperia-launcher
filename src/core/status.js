// Status des Imperia-Netzwerks per Minecraft „Server List Ping“ (Velocity meldet die Spieler im gesamten Netzwerk).
'use strict';
const net = require('net');
const dns = require('dns').promises;

const HOST = process.env.IMPERIA_STATUS_HOST || 'stymhd.de'; // Override nur für Tests
const PROTOCOL = 776; // 26.2

const varint = (n) => { const b = []; do { let x = n & 0x7f; n >>>= 7; if (n) x |= 0x80; b.push(x); } while (n); return Buffer.from(b); };
const str = (s) => { const d = Buffer.from(s, 'utf8'); return Buffer.concat([varint(d.length), d]); };
function readVarint(buf, pos) {
  let val = 0, shift = 0;
  for (;;) {
    if (pos >= buf.length) return null;
    const b = buf[pos++];
    val |= (b & 0x7f) << shift;
    if (!(b & 0x80)) return [val, pos];
    shift += 7;
    if (shift > 35) throw new Error('VarInt zu lang');
  }
}

async function resolve() {
  try {
    const srv = await dns.resolveSrv(`_minecraft._tcp.${HOST}`);
    if (srv.length) return { host: srv[0].name, port: srv[0].port };
  } catch { /* kein SRV-Eintrag */ }
  return { host: HOST, port: 25565 };
}

const plain = (c) => (typeof c === 'string' ? c : c ? (c.text || '') + (c.extra || []).map(plain).join('') : '');

async function ping(timeout = 5000) {
  const { host, port } = await resolve();
  return new Promise((resolveP) => {
    const started = Date.now();
    const sock = net.createConnection({ host, port });
    let buf = Buffer.alloc(0), done = false;
    const finish = (r) => { if (done) return; done = true; sock.destroy(); resolveP(r); };
    sock.setTimeout(timeout, () => finish({ online: false }));
    sock.on('error', () => finish({ online: false }));
    sock.on('connect', () => {
      const hs = Buffer.concat([varint(0), varint(PROTOCOL), str(HOST), Buffer.from([port >> 8, port & 255]), varint(1)]);
      sock.write(Buffer.concat([varint(hs.length), hs, varint(1), varint(0)]));
    });
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      try {
        const len = readVarint(buf, 0); if (!len || buf.length < len[1] + len[0]) return;
        const id = readVarint(buf, len[1]); const sl = readVarint(buf, id[1]);
        const json = JSON.parse(buf.subarray(sl[1], sl[1] + sl[0]).toString('utf8'));
        finish({
          online: true, players: json.players?.online ?? 0, max: json.players?.max ?? 0,
          version: json.version?.name || '', motd: plain(json.description).replace(/§./g, ''), latency: Date.now() - started,
          // Wartung (ganzes Netzwerk) bzw. gesperrte Unterserver – vom Proxy im Ping gemeldet
          maintenance: /wartung/i.test(json.version?.name || ''),
          locked: (json.players?.sample || []).map((s) => String(s.name || '').replace(/§./g, '')).filter((n) => /^Wartung:/i.test(n)).map((n) => n.replace(/^Wartung:\s*/i, '')),
        });
      } catch { finish({ online: false }); }
    });
  });
}

module.exports = { ping, HOST };
