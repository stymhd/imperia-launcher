// Minecraft + Fabric installieren und starten.
'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execFile } = require('child_process');
const P = require('./paths');
const { fetchJson, download, pool } = require('./net');

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const FABRIC_META = 'https://meta.fabricmc.net/v2';

const OS_NAME = process.platform === 'win32' ? 'windows' : process.platform === 'darwin' ? 'osx' : 'linux';
const OS_ARCH = process.arch === 'ia32' ? 'x86' : process.arch === 'x64' ? 'x86_64' : process.arch;

function rulesAllow(rules, features = {}) {
  if (!rules || !rules.length) return true;
  let allowed = false;
  for (const r of rules) {
    let match = true;
    if (r.os) {
      if (r.os.name && r.os.name !== OS_NAME) match = false;
      if (r.os.arch && r.os.arch !== OS_ARCH) match = false;
    }
    if (r.features) for (const [k, v] of Object.entries(r.features)) if (!!features[k] !== v) match = false;
    if (match) allowed = r.action === 'allow';
  }
  return allowed;
}

function mavenPath(name) {
  const [group, artifact, version, classifier] = name.split(':');
  const file = `${artifact}-${version}${classifier ? '-' + classifier : ''}.jar`;
  return path.posix.join(...group.split('.'), artifact, version, file);
}
const libKey = (name) => { const p = name.split(':'); return [p[0], p[1], p[3] || ''].join(':'); };

// Lädt eine JSON-Datei; fällt offline auf die zwischengespeicherte Kopie zurück
async function cachedJson(url, cacheFile) {
  try {
    const data = await fetchJson(url);
    fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
    fs.writeFileSync(cacheFile, JSON.stringify(data));
    return data;
  } catch (e) {
    if (fs.existsSync(cacheFile)) return JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    throw e;
  }
}

async function resolveVersion(mcVersion) {
  const manifest = await cachedJson(MANIFEST, path.join(P.versions, 'version_manifest_v2.json'));
  const entry = manifest.versions.find((v) => v.id === mcVersion);
  if (!entry) throw new Error(`Minecraft ${mcVersion} wurde nicht gefunden.`);
  const vanilla = await cachedJson(entry.url, path.join(P.versions, mcVersion, `${mcVersion}.json`));

  const loaders = await cachedJson(`${FABRIC_META}/versions/loader/${mcVersion}`, path.join(P.versions, mcVersion, 'fabric-loaders.json'));
  if (!loaders.length) throw new Error(`Fabric unterstützt ${mcVersion} (noch) nicht.`);
  const loader = (loaders.find((l) => l.loader.stable) || loaders[0]).loader.version;
  const fabric = await cachedJson(
    `${FABRIC_META}/versions/loader/${mcVersion}/${loader}/profile/json`,
    path.join(P.versions, mcVersion, `fabric-${loader}.json`),
  );
  return { vanilla, fabric, loader };
}

function collectLibraries({ vanilla, fabric }) {
  const libs = [];
  const seen = new Set();
  for (const l of fabric.libraries || []) {
    const rel = mavenPath(l.name);
    const base = (l.url || 'https://maven.fabricmc.net/').replace(/\/?$/, '/');
    seen.add(libKey(l.name));
    libs.push({ path: path.join(P.libraries, rel), url: base + rel, sha1: l.sha1, size: l.size });
  }
  for (const l of vanilla.libraries) {
    if (!rulesAllow(l.rules)) continue;
    if (seen.has(libKey(l.name))) continue; // Fabric-Version hat Vorrang
    const a = l.downloads?.artifact;
    if (!a) continue;
    seen.add(libKey(l.name));
    libs.push({ path: path.join(P.libraries, a.path), url: a.url, sha1: a.sha1, size: a.size });
  }
  return libs;
}

async function install(mcVersion, onProgress) {
  const progress = (frac, text) => onProgress && onProgress(frac, text);
  progress(0, 'Versionsdaten werden geladen …');
  const v = await resolveVersion(mcVersion);
  const { vanilla } = v;

  // Client-Jar & Bibliotheken
  const clientJar = path.join(P.versions, mcVersion, `${mcVersion}.jar`);
  const libs = collectLibraries(v);
  const jobs = [
    { path: clientJar, url: vanilla.downloads.client.url, sha1: vanilla.downloads.client.sha1, size: vanilla.downloads.client.size },
    ...libs,
  ];
  if (vanilla.logging?.client?.file) {
    const f = vanilla.logging.client.file;
    jobs.push({ path: path.join(P.assets, 'log_configs', f.id), url: f.url, sha1: f.sha1, size: f.size });
  }
  await pool(jobs, 12, (j) => download(j.url, j.path, { sha1: j.sha1, size: j.size }),
    (d, t) => progress(0.05 + 0.25 * (d / t), `Bibliotheken (${d}/${t})`));

  // Assets
  const idxFile = path.join(P.assets, 'indexes', `${vanilla.assetIndex.id}.json`);
  await download(vanilla.assetIndex.url, idxFile, { sha1: vanilla.assetIndex.sha1 });
  const index = JSON.parse(fs.readFileSync(idxFile, 'utf8'));
  const objects = Object.values(index.objects);
  const unique = [...new Map(objects.map((o) => [o.hash, o])).values()];
  await pool(unique, 32, (o) => {
    const sub = o.hash.slice(0, 2);
    return download(`https://resources.download.minecraft.net/${sub}/${o.hash}`, path.join(P.assets, 'objects', sub, o.hash), { sha1: o.hash, size: o.size, quick: true });
  }, (d, t) => progress(0.3 + 0.5 * (d / t), `Assets (${d}/${t})`));

  return { ...v, clientJar, libs };
}

// JVM-Parameter: G1 mit kurzen Pausenzielen. G1 braucht kaum Hintergrund-Threads und lässt dem Render-Thread
// (und anderen Programmen) die CPU – ZGC kostete auf Rechnern mit wenigen Kernen spürbar FPS.
// Speicher wird nur bei Bedarf belegt (kein AlwaysPreTouch, kleines -Xms), damit andere Programme nichts verlieren.
function performanceJvmArgs(ramMb, javaMajor) {
  const cores = os.cpus().length;
  const args = [
    `-Xms${Math.min(ramMb, 1024)}M`, `-Xmx${ramMb}M`,
    '-XX:+UseG1GC',
    '-XX:+UnlockExperimentalVMOptions',
    '-XX:MaxGCPauseMillis=37',
    '-XX:G1NewSizePercent=20', '-XX:G1MaxNewSizePercent=40', '-XX:G1ReservePercent=20',
    '-XX:G1HeapRegionSize=16M', '-XX:G1MixedGCCountTarget=4', '-XX:InitiatingHeapOccupancyPercent=15',
    '-XX:+ParallelRefProcEnabled', '-XX:+DisableExplicitGC', '-XX:+PerfDisableSharedMem',
    `-XX:ConcGCThreads=${Math.max(1, Math.min(4, Math.floor(cores / 4)))}`,
    '-Dfile.encoding=UTF-8',
  ];
  if (javaMajor >= 25) args.push('-XX:+UseCompactObjectHeaders'); // JEP 519: weniger Speicher pro Objekt
  return args;
}

// Windows: Minecraft auf der dedizierten Grafikkarte ausführen (Laptops mit Onboard-GPU) – nur für diese javaw.exe
function preferHighPerformanceGpu(javaPath) {
  if (process.platform !== 'win32') return;
  execFile('reg', ['add', 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences', '/v', javaPath, '/t', 'REG_SZ', '/d', 'GpuPreference=2;', '/f'],
    { windowsHide: true }, () => {});
}

function buildArgs(inst, { java, account, settings, extraJvm = [] }) {
  const { vanilla, fabric, clientJar, libs } = inst;
  const sep = path.delimiter;
  const classpath = [...libs.map((l) => l.path), clientJar].join(sep);
  const nativesDir = path.join(P.natives, vanilla.id);
  fs.mkdirSync(nativesDir, { recursive: true });
  const vars = {
    auth_player_name: account.name,
    version_name: `${vanilla.id}-fabric`,
    game_directory: P.instance,
    assets_root: P.assets,
    assets_index_name: vanilla.assetIndex.id,
    auth_uuid: account.uuid,
    auth_access_token: account.accessToken,
    clientid: '',
    auth_xuid: account.xuid || '0',
    user_type: 'msa',
    version_type: 'Imperia',
    natives_directory: nativesDir,
    launcher_name: 'imperia-launcher',
    launcher_version: '1.0.0',
    classpath,
    classpath_separator: sep,
    library_directory: P.libraries,
    resolution_width: String(settings.width || 1280),
    resolution_height: String(settings.height || 720),
  };
  const features = { has_custom_resolution: true };
  // Optional direkt auf einen Server verbinden (Minecraft „Quick Play“)
  if (settings.quickPlayServer) { features.is_quick_play_multiplayer = true; vars.quickPlayMultiplayer = settings.quickPlayServer; }
  const sub = (s) => s.replace(/\$\{([^}]+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const expand = (list = []) => {
    const out = [];
    for (const a of list) {
      if (typeof a === 'string') out.push(sub(a));
      else if (rulesAllow(a.rules, features)) for (const x of [].concat(a.value)) out.push(sub(x));
    }
    return out;
  };
  const javaMajor = vanilla.javaVersion?.majorVersion || 21;
  const jvm = [...performanceJvmArgs(settings.ramMb, javaMajor), ...extraJvm, ...expand(fabric.arguments?.jvm), ...expand(vanilla.arguments.jvm)];
  if (vanilla.logging?.client?.argument) {
    jvm.push(vanilla.logging.client.argument.replace('${path}', path.join(P.assets, 'log_configs', vanilla.logging.client.file.id)));
  }
  const game = [...expand(vanilla.arguments.game), ...expand(fabric.arguments?.game)];
  return [...jvm, fabric.mainClass, ...game];
}

function launch(inst, opts, onLog, onExit) {
  const args = buildArgs(inst, opts);
  fs.mkdirSync(P.logs, { recursive: true });
  const logFile = fs.createWriteStream(path.join(P.logs, 'launcher-game.log'));
  const safeArgs = args.map((a) => (a === opts.account.accessToken ? '***' : a));
  logFile.write(`> ${opts.java} ${safeArgs.join(' ')}${os.EOL}${os.EOL}`);
  preferHighPerformanceGpu(opts.java);
  const child = spawn(opts.java, args, { cwd: P.instance, windowsHide: false });
  // Normale Prozesspriorität: Minecraft soll andere Programme nicht ausbremsen
  const handle = (d) => { const s = d.toString(); logFile.write(s); onLog && onLog(s); };
  child.stdout.on('data', handle);
  child.stderr.on('data', handle);
  child.on('error', (e) => { handle(`Startfehler: ${e.message}\n`); onExit && onExit(-1); });
  child.on('close', (code) => { logFile.end(); onExit && onExit(code); });
  return child;
}

module.exports = { install, launch, rulesAllow, mavenPath };
