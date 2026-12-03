// Deutsche Sprachdateien mit großen Anfangsbuchstaben (passt zur Kapitälchen-Schrift).
// Wird bei jedem Start aus den Original-Dateien (Minecraft + installierte Mods) erzeugt.
'use strict';
const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const P = require('./paths');

const LANG = 'de_de';
// Kleinbuchstabe am Wortanfang (nach Leerraum, Klammer, Anführungszeichen, Bindestrich oder Schrägstrich).
// Platzhalter wie %s oder %1$s bleiben unberührt, da davor % bzw. $ steht.
const WORD_START = /(^|[\s(\[„“"«»\/\-–—])(\p{Ll})/gu;
const titleCase = (s) => s.replace(WORD_START, (_m, pre, ch) => (ch === 'ß' ? pre + ch : pre + ch.toUpperCase()));

function transform(json) {
  const out = {};
  for (const [k, v] of Object.entries(json)) out[k] = typeof v === 'string' ? titleCase(v) : v;
  return out;
}

function writeLang(packDir, ns, json) {
  const dir = path.join(packDir, 'assets', ns, 'lang');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${LANG}.json`);
  let merged = transform(json);
  try { merged = { ...JSON.parse(fs.readFileSync(file, 'utf8')), ...merged }; } catch { /* neu */ }
  fs.writeFileSync(file, JSON.stringify(merged));
}

const LANG_ENTRY = new RegExp(`^assets/([^/]+)/lang/${LANG}\\.json$`);
function scanJar(zip, packDir, depth = 0) {
  for (const e of zip.getEntries()) {
    const m = LANG_ENTRY.exec(e.entryName);
    if (m) { try { writeLang(packDir, m[1], JSON.parse(e.getData().toString('utf8').replace(/^﻿/, ''))); } catch { /* defekt */ } }
    else if (depth === 0 && /^META-INF\/jars\/.*\.jar$/.test(e.entryName)) {
      try { scanJar(new AdmZip(e.getData()), packDir, 1); } catch { /* kein Zip */ }
    }
  }
}

function buildGermanCaps(packDir, assetIndexId) {
  // Vanilla
  try {
    const index = JSON.parse(fs.readFileSync(path.join(P.assets, 'indexes', `${assetIndexId}.json`), 'utf8'));
    const obj = index.objects[`minecraft/lang/${LANG}.json`];
    if (obj) writeLang(packDir, 'minecraft', JSON.parse(fs.readFileSync(path.join(P.assets, 'objects', obj.hash.slice(0, 2), obj.hash), 'utf8')));
  } catch { /* Assets fehlen */ }
  // Mods
  const modsDir = path.join(P.instance, 'mods');
  let jars = [];
  try { jars = fs.readdirSync(modsDir).filter((f) => f.endsWith('.jar')); } catch { /* keine Mods */ }
  for (const j of jars) { try { scanJar(new AdmZip(path.join(modsDir, j)), packDir); } catch { /* defekt */ } }
}

module.exports = { buildGermanCaps, titleCase };
