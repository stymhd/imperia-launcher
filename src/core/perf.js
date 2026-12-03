'use strict';
// Leistung & Qualität (Launcher-Tab „Leistung“ und Spielmenü Esc → Leistung): Grafikoptionen in der options.txt,
// Imperia-Boosts in instance/config/imperia.json und gespeicherte Profile in instance/imperia-perf-profiles.json.
// Das Spiel (mod: net.imperia.client.PerfProfiles) liest und schreibt dieselbe Profildatei mit demselben Format.
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('./paths');

const OPTIONS_FILE = () => path.join(P.instance, 'options.txt');
const PROFILES_FILE = () => path.join(P.instance, 'imperia-perf-profiles.json');
const IMPERIA_FILE = () => path.join(P.instance, 'config', 'imperia.json');

// Schlüssel ↔ options.txt (Format im Profil: Zahlen, true/false, Wolken/Partikel als Wort)
const KEYS = {
  renderDistance: { def: 10, min: 2, max: 32, int: true },
  simulationDistance: { def: 10, min: 5, max: 32, int: true },
  maxFps: { def: 260, min: 10, max: 260, int: true },
  enableVsync: { def: false, bool: true },
  renderClouds: { def: 'fancy', list: ['off', 'fast', 'fancy'] },
  particles: { def: 'all', list: ['all', 'decreased', 'minimal'] },
  ao: { def: true, bool: true },
  entityShadows: { def: true, bool: true },
  entityDistanceScaling: { def: 1, min: 0.5, max: 5 },
  biomeBlendRadius: { def: 2, min: 0, max: 7, int: true },
  mipmapLevels: { def: 4, min: 0, max: 4, int: true },
  cutoutLeaves: { def: true, bool: true },
  improvedTransparency: { def: false, bool: true },
  weatherRadius: { def: 10, min: 3, max: 10, int: true },
  shaders: { def: false, bool: true }, // Iris: config/iris.properties enableShaders – kostet mit Abstand die meisten FPS
};
const IRIS_FILE = () => path.join(P.instance, 'config', 'iris.properties');
function readShaders() { return readLines(IRIS_FILE()).some((l) => /^enableShaders\s*=\s*true/.test(l.trim())); }
function writeShaders(on) {
  const lines = readLines(IRIS_FILE()).filter((l) => l.trim());
  let found = false;
  const out = lines.map((l) => (/^enableShaders\s*=/.test(l.trim()) ? ((found = true), `enableShaders=${on}`) : l));
  if (!found) out.push(`enableShaders=${on}`);
  fs.mkdirSync(path.dirname(IRIS_FILE()), { recursive: true });
  fs.writeFileSync(IRIS_FILE(), out.join('\n') + '\n');
}
const BOOSTS = ['boostEntities', 'boostParticles', 'boostNames'];
const CLOUD_TXT = { off: '"false"', fast: '"fast"', fancy: '"true"' };

// Eingebaute Voreinstellungen (identisch im Spiel)
const PRESETS = [
  { id: 'fps', name: 'FPS-Boost', desc: 'Maximale Bilder pro Sekunde – für schwache PCs und PvP',
    options: { renderDistance: 6, simulationDistance: 5, maxFps: 260, enableVsync: false, renderClouds: 'off', particles: 'minimal', ao: false, entityShadows: false, entityDistanceScaling: 0.75, biomeBlendRadius: 0, mipmapLevels: 0, cutoutLeaves: false, improvedTransparency: false, weatherRadius: 3, shaders: false },
    boosts: { boostEntities: true, boostParticles: true, boostNames: true } },
  { id: 'balanced', name: 'Ausgewogen', desc: 'Gute Optik bei stabilen FPS – für die meisten PCs',
    options: { renderDistance: 10, simulationDistance: 8, maxFps: 260, enableVsync: false, renderClouds: 'fast', particles: 'decreased', ao: true, entityShadows: true, entityDistanceScaling: 1, biomeBlendRadius: 2, mipmapLevels: 2, cutoutLeaves: true, improvedTransparency: false, weatherRadius: 6, shaders: false },
    boosts: { boostEntities: true, boostParticles: true, boostNames: true } },
  { id: 'quality', name: 'Qualität', desc: 'Schöne Weitsicht und Details – für starke PCs',
    options: { renderDistance: 16, simulationDistance: 10, maxFps: 260, enableVsync: false, renderClouds: 'fancy', particles: 'all', ao: true, entityShadows: true, entityDistanceScaling: 1.25, biomeBlendRadius: 5, mipmapLevels: 4, cutoutLeaves: true, improvedTransparency: false, weatherRadius: 10 },
    boosts: { boostEntities: true, boostParticles: false, boostNames: false } },
  { id: 'ultra', name: 'Ultra', desc: 'Alles auf Maximum – für High-End-PCs',
    options: { renderDistance: 24, simulationDistance: 12, maxFps: 260, enableVsync: false, renderClouds: 'fancy', particles: 'all', ao: true, entityShadows: true, entityDistanceScaling: 2, biomeBlendRadius: 7, mipmapLevels: 4, cutoutLeaves: true, improvedTransparency: true, weatherRadius: 10 },
    boosts: { boostEntities: false, boostParticles: false, boostNames: false } },
];

function readLines(file) { try { return fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { return []; } }

function clean(k, v) {
  const d = KEYS[k];
  if (!d) return undefined;
  if (d.bool) return v === true || v === 'true';
  if (d.list) return d.list.includes(v) ? v : d.def;
  let n = Number(v);
  if (!Number.isFinite(n)) n = d.def;
  n = Math.max(d.min, Math.min(d.max, n));
  return d.int ? Math.round(n) : Math.round(n * 100) / 100;
}

/** Aktuelle Werte aus der options.txt (fehlende = Standard). */
function readOptions() {
  const raw = {};
  for (const l of readLines(OPTIONS_FILE())) { const i = l.indexOf(':'); if (i > 0) raw[l.slice(0, i)] = l.slice(i + 1); }
  const out = {};
  for (const k of Object.keys(KEYS)) {
    if (k === 'shaders') { out[k] = readShaders(); continue; }
    let v = raw[k];
    if (v === undefined) { out[k] = KEYS[k].def; continue; }
    if (k === 'renderClouds') v = { '"false"': 'off', '"fast"': 'fast', '"true"': 'fancy', false: 'off', fast: 'fast', true: 'fancy' }[v] || 'fancy';
    else if (k === 'particles') v = ['all', 'decreased', 'minimal'][Number(v)] || 'all';
    out[k] = clean(k, v);
  }
  return out;
}

function writeOptions(opts) {
  const lines = readLines(OPTIONS_FILE()).filter((l) => l.trim());
  const set = new Map();
  for (const [k, v0] of Object.entries(opts || {})) {
    const v = clean(k, v0);
    if (v === undefined) continue;
    if (k === 'shaders') { writeShaders(v); continue; }
    set.set(k, k === 'renderClouds' ? CLOUD_TXT[v] : k === 'particles' ? String(KEYS.particles.list.indexOf(v)) : String(v));
  }
  if (!set.size) return;
  set.set('graphicsPreset', '"custom"');
  const out = lines.map((l) => { const i = l.indexOf(':'); const k = i > 0 ? l.slice(0, i) : null; if (k && set.has(k)) { const v = set.get(k); set.delete(k); return `${k}:${v}`; } return l; });
  for (const [k, v] of set) out.push(`${k}:${v}`);
  fs.mkdirSync(P.instance, { recursive: true });
  fs.writeFileSync(OPTIONS_FILE(), out.join('\n') + '\n');
}

function readImperia() { try { return JSON.parse(fs.readFileSync(IMPERIA_FILE(), 'utf8')); } catch { return {}; } }
function readBoosts() { const j = readImperia(); const o = {}; for (const b of BOOSTS) o[b] = j[b] !== false; return o; }
function writeBoosts(b) {
  if (!b) return;
  const j = readImperia();
  for (const k of BOOSTS) if (typeof b[k] === 'boolean') j[k] = b[k];
  fs.mkdirSync(path.dirname(IMPERIA_FILE()), { recursive: true });
  fs.writeFileSync(IMPERIA_FILE(), JSON.stringify(j, null, 2));
}

function readProfiles() {
  try {
    const j = JSON.parse(fs.readFileSync(PROFILES_FILE(), 'utf8'));
    return { active: typeof j.active === 'string' ? j.active : '', profiles: Array.isArray(j.profiles) ? j.profiles.filter((p) => p && typeof p.name === 'string') : [] };
  } catch { return { active: '', profiles: [] }; }
}
function writeProfiles(p) {
  const safe = { active: String(p.active || ''), profiles: (p.profiles || []).slice(0, 30).map((x) => ({
    name: String(x.name).slice(0, 32), created: Number(x.created) || Date.now(),
    options: Object.fromEntries(Object.entries(x.options || {}).map(([k, v]) => [k, clean(k, v)]).filter(([, v]) => v !== undefined)),
    boosts: Object.fromEntries(BOOSTS.filter((b) => typeof x.boosts?.[b] === 'boolean').map((b) => [b, x.boosts[b]])),
    mods: Object.fromEntries(Object.entries(x.mods || {}).filter(([, v]) => typeof v === 'boolean')),
  })) };
  fs.mkdirSync(P.instance, { recursive: true });
  fs.writeFileSync(PROFILES_FILE(), JSON.stringify(safe, null, 2));
  return safe;
}

let gpuName = '';
function system() {
  const cpus = os.cpus();
  return { cpu: (cpus[0]?.model || 'Unbekannt').replace(/\s+/g, ' ').trim(), cores: cpus.length, ramMb: Math.round(os.totalmem() / 1048576), freeMb: Math.round(os.freemem() / 1048576), gpu: gpuName };
}
async function detectGpu(app) {
  try {
    const info = await app.getGPUInfo('complete');
    const r = info?.auxAttributes?.glRenderer || '';
    const m = /ANGLE \([^,]*,\s*([^,(]+?)(?:\s*\(|,|\))/.exec(r);
    gpuName = (m ? m[1] : r).replace(/Direct3D.*$/i, '').trim();
  } catch { /* egal */ }
}

module.exports = { KEYS, BOOSTS, PRESETS, readOptions, writeOptions, readBoosts, writeBoosts, readProfiles, writeProfiles, system, detectGpu };
