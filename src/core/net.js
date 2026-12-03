// Netzwerk-Helfer: JSON laden, Dateien mit SHA-1-Prüfung herunterladen, parallele Warteschlange.
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const UA = 'ImperiaLauncher (+https://www.stymhd.de)';

async function fetchRetry(url, opts = {}, tries = 4) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers || {}) } });
      if (res.status >= 500 || res.status === 429) throw new Error(`HTTP ${res.status} bei ${url}`);
      return res;
    } catch (e) {
      lastErr = e;
      await new Promise((r) => setTimeout(r, 400 * 2 ** i));
    }
  }
  throw lastErr;
}

async function fetchJson(url, opts) {
  const res = await fetchRetry(url, opts);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status} bei ${url}`);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return res.json();
}

const sha1 = (buf) => crypto.createHash('sha1').update(buf).digest('hex');

function sha1File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha1');
    fs.createReadStream(file).on('data', (d) => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

// Prüft, ob eine Datei bereits passt (Größe und optional Hash)
async function isValid(file, { sha1: hash, size, quick } = {}) {
  let st;
  try { st = await fs.promises.stat(file); } catch { return false; }
  if (size != null && st.size !== size) return false;
  if (!hash || quick) return true;
  return (await sha1File(file)) === hash;
}

async function download(url, dest, { sha1: hash, size, quick } = {}) {
  if (await isValid(dest, { sha1: hash, size, quick })) return false;
  await fs.promises.mkdir(path.dirname(dest), { recursive: true });
  let lastErr;
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetchRetry(url);
      if (!res.ok) throw new Error(`HTTP ${res.status} bei ${url}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (hash && sha1(buf) !== hash) throw new Error(`Prüfsumme falsch: ${path.basename(dest)}`);
      const tmp = dest + '.part';
      await fs.promises.writeFile(tmp, buf);
      await fs.promises.rename(tmp, dest);
      return true;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

// Führt Aufgaben mit begrenzter Parallelität aus und meldet den Fortschritt
async function pool(items, concurrency, worker, onProgress) {
  let done = 0, next = 0;
  const total = items.length;
  async function run() {
    while (next < total) {
      const item = items[next++];
      await worker(item);
      done++;
      if (onProgress) onProgress(done, total);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, run));
}

module.exports = { fetchRetry, fetchJson, download, pool, sha1, sha1File, isValid, UA };
