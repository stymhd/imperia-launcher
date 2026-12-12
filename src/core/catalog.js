// Geprüfte Mod-Liste. Nur Mods ohne unfairen Spielvorteil (keine Freecam, X-Ray, Auto-Totem,
// Minimap-Radar-Cheats, Auto-Sortieren, Freie Kamera, PvP-Zielhilfen usw.). Seit 07.12.2026 auch ohne Mouse Tweaks
// (Items per Ziehen/Mausrad automatisch verschieben) – nichts, was Items selbsttätig bewegt oder ausrüstet.
// Wer eine entfernte Mod noch hat: syncMods löscht sie beim nächsten Start (sie stand im Mod-Stand des Launchers).
// Distant Horizons ist ausdrücklich erlaubt, Bobby seit 05.12.2026 auch: Er zeigt nur Chunks, die man schon gesehen hat –
// Erze verschleiert der Server (Paper-Anti-X-Ray), im Zwischenspeicher steht also nichts Verwertbares.
// excludes: Mods, die nicht zusammen laufen sollen (Schalter des einen schaltet den anderen aus).
// Benötigte Bibliotheken (z. B. Fabric Language Kotlin, YACL, Cloth Config) werden automatisch nachgeladen.
'use strict';

const GROUPS = {
  perf: 'Performance',
  standard: 'Imperia-Standard',
  extra: 'Weitere geprüfte Mods',
};

const MOD_CATALOG = [
  // ---- Basis
  { slug: 'fabric-api', name: 'Fabric API', desc: 'Basis für viele Mods', group: 'standard', required: true },

  // ---- Performance
  { slug: 'sodium', name: 'Sodium', desc: 'Neue Render-Engine – massiv mehr FPS', group: 'perf', default: true },
  { slug: 'lithium', name: 'Lithium', desc: 'Optimiert Spiellogik, Physik und KI', group: 'perf', default: true },
  { slug: 'ferrite-core', name: 'FerriteCore', desc: 'Deutlich weniger Arbeitsspeicher', group: 'perf', default: true },
  { slug: 'immediatelyfast', name: 'ImmediatelyFast', desc: 'Schnelleres GUI-, Text- und Entity-Rendering', group: 'perf', default: true },
  { slug: 'entityculling', name: 'Entity Culling', desc: 'Rendert keine verdeckten (Block-)Entities', group: 'perf', default: true },
  { slug: 'moreculling', name: 'More Culling', desc: 'Zusätzliches Culling für Blöcke und Blätter', group: 'perf', default: true },
  { slug: 'dynamic-fps', name: 'Dynamic FPS', desc: 'Spart Leistung, wenn das Fenster im Hintergrund ist', group: 'perf', default: true },
  { slug: 'krypton', name: 'Krypton', desc: 'Optimierter Netzwerk-Stack', group: 'perf', default: true },
  { slug: 'badoptimizations', name: 'BadOptimizations', desc: 'Viele kleine Client-Optimierungen', group: 'perf', default: true },
  { slug: 'sodium-extra', name: 'Sodium Extra', desc: 'FPS-Anzeige & zusätzliche Grafikoptionen', group: 'perf', default: true },
  { slug: 'debugify', name: 'Debugify', desc: 'Behebt viele Minecraft-Bugs (auch Performance-Bugs)', group: 'perf', default: true },
  { slug: 'fastquit', name: 'FastQuit', desc: 'Sofort zurück ins Menü, Welt speichert im Hintergrund', group: 'perf', default: false },
  { slug: 'ksyxis', name: 'Ksyxis', desc: 'Welten laden schneller', group: 'perf', default: false },
  { slug: 'language-reload', name: 'Language Reload', desc: 'Schnellerer Sprachwechsel', group: 'perf', default: false },
  { slug: 'c2me-fabric', name: 'C2ME', desc: 'Parallele Chunk-Generierung (Alpha)', group: 'perf', default: false },
  { slug: 'scalablelux', name: 'ScalableLux', desc: 'Schnellere Licht-Engine (Alpha)', group: 'perf', default: false },
  { slug: 'particle-core', name: 'Particle Core', desc: 'Partikel schneller rendern, unsichtbare weglassen', group: 'perf', default: true },
  { slug: 'noxesium', name: 'Noxesium', desc: 'Weitere Client-Optimierungen (auch im NoRisk Client)', group: 'perf', default: true },
  { slug: 'lazy-language-loader', name: 'Lazy Language Loader', desc: 'Schnellerer Spielstart', group: 'perf', default: true },
  { slug: 'fast-ip-ping', name: 'Fast IP Ping', desc: 'Schnellere Serververbindung', group: 'perf', default: true },
  { slug: 'cull-leaves', name: 'Cull Leaves', desc: 'Innere Blätter nicht rendern – mehr FPS in Wäldern', group: 'perf', default: false },

  // ---- Imperia-Standard
  { slug: 'iris', name: 'Iris Shaders', desc: 'Shader-Unterstützung', group: 'standard', default: true },
  { slug: 'simple-voice-animations', name: 'Simple Voice Animations', desc: 'Mund- und Kopfbewegung beim Sprechen im Imperia-Voice', group: 'extra' },
  { slug: 'xaeros-minimap', name: "Xaero's Minimap", desc: 'Minimap', group: 'standard', default: true },
  { slug: 'xaeros-world-map', name: "Xaero's World Map", desc: 'Weltkarte', group: 'standard', default: true },
  { slug: 'zoomify', name: 'Zoomify', desc: 'Zoom-Funktion', group: 'standard', default: true },
  { slug: 'gamma-utils', name: 'Gamma Utils', desc: 'Helligkeit/Fullbright per Taste – mit Shadern den Nachtsicht-Modus nutzen (Tastenbelegung „Gamma Utils“)', group: 'standard', default: false },
  { slug: 'controlling', name: 'Controlling', desc: 'Suchbare Tastenbelegung', group: 'standard', default: true },

  // ---- Weitere geprüfte Mods (optional)
  { slug: 'modmenu', name: 'Mod Menu', desc: 'Übersicht & Einstellungen aller Mods', group: 'extra' },
  { slug: 'reeses-sodium-options', name: "Reese's Sodium Options", desc: 'Übersichtlicheres Sodium-Menü', group: 'extra' },
  { slug: 'appleskin', name: 'AppleSkin', desc: 'Zeigt Sättigung von Essen', group: 'extra' },
  { slug: 'shulkerboxtooltip', name: 'Shulker Box Tooltip', desc: 'Vorschau von Shulker-Inhalten', group: 'extra' },
  { slug: 'litematica', name: 'Litematica', desc: 'Baupläne (Schematics) als Vorlage einblenden – ohne Drucker', group: 'extra' },
  { slug: 'jei', name: 'Just Enough Items', desc: 'Rezeptbuch für alle Items', group: 'extra' },
  { slug: 'durability-tooltip', name: 'Durability Tooltip', desc: 'Haltbarkeit im Tooltip', group: 'extra' },
  { slug: 'held-item-info', name: 'Held Item Info', desc: 'Mehr Infos zum gehaltenen Item', group: 'extra' },
  { slug: 'status-effect-bars', name: 'Status Effect Bars', desc: 'Restdauer von Effekten als Balken', group: 'extra' },
  { slug: 'better-mount-hud', name: 'Better Mount HUD', desc: 'Besseres HUD beim Reiten', group: 'extra' },
  { slug: 'betterf3', name: 'BetterF3', desc: 'Aufgeräumter F3-Bildschirm', group: 'extra' },
  { slug: 'paginatedadvancements', name: 'Paginated Advancements', desc: 'Besseres Fortschrittsmenü', group: 'extra' },
  { slug: 'chat-heads', name: 'Chat Heads', desc: 'Spielerköpfe im Chat', group: 'extra' },
  { slug: 'no-chat-reports', name: 'No Chat Reports', desc: 'Chat-Signaturen deaktivieren', group: 'extra' },
  { slug: '3dskinlayers', name: '3D Skin Layers', desc: '3D-Darstellung der Skin-Ebenen', group: 'extra' },
  { slug: 'capes', name: 'Capes', desc: 'Umhänge anderer Anbieter anzeigen', group: 'extra' },
  { slug: 'wavey-capes', name: 'Wavey Capes', desc: 'Physikalisch wehende Umhänge', group: 'extra' },
  { slug: 'not-enough-animations', name: 'Not Enough Animations', desc: 'Zusätzliche Spieleranimationen', group: 'extra' },
  { slug: 'first-person-model', name: 'First-person Model', desc: 'Eigener Körper in der Ego-Ansicht', group: 'extra' },
  { slug: 'continuity', name: 'Continuity', desc: 'Verbundenes Glas ohne Rahmen (wie OptiFine) und weitere verbundene Texturen', group: 'standard', default: true },
  { slug: 'entity-model-features', name: 'Entity Model Features', desc: 'Eigene Entity-Modelle aus Ressourcenpaketen', group: 'extra' },
  { slug: 'entitytexturefeatures', name: 'Entity Texture Features', desc: 'Zufällige/emissive Entity-Texturen', group: 'extra' },
  { slug: 'lambdynamiclights', name: 'LambDynamicLights', desc: 'Fackeln in der Hand leuchten', group: 'extra' },
  { slug: 'visuality', name: 'Visuality', desc: 'Zusätzliche Partikel', group: 'extra' },
  { slug: 'particle-rain', name: 'Particle Rain', desc: 'Schönerer Regen & Schnee', group: 'extra' },
  { slug: 'ambientsounds', name: 'AmbientSounds', desc: 'Atmosphärische Umgebungsgeräusche', group: 'extra' },
  { slug: 'presence-footsteps', name: 'Presence Footsteps', desc: 'Realistische Schrittgeräusche', group: 'extra' },
  { slug: 'sound-physics-remastered', name: 'Sound Physics Remastered', desc: 'Hall & Dämpfung von Geräuschen', group: 'extra' },
  { slug: 'cubes-without-borders', name: 'Cubes Without Borders', desc: 'Randloser Vollbildmodus', group: 'extra' },
  { slug: 'e4mc', name: 'e4mc', desc: 'LAN-Welten übers Internet teilen', group: 'extra' },
  { slug: 'distanthorizons', name: 'Distant Horizons', desc: 'Riesige Sichtweite durch LOD-Rendering', group: 'extra' },
  { slug: 'bobby', name: 'Bobby', desc: 'Merkt sich gesehene Chunks – größere Sichtweite als der Server', group: 'extra' },
  // Oberfläche & Komfort
  { slug: 'jade', name: 'Jade', desc: 'Zeigt, worauf du schaust (Block/Entity-Infos)', group: 'extra' },
  { slug: 'held-item-tooltips', name: 'Held Item Tooltips', desc: 'Infos zum Item in der Hand', group: 'extra' },
  { slug: 'enchantment-descriptions', name: 'Enchantment Descriptions', desc: 'Erklärt Verzauberungen', group: 'extra' },
  { slug: 'item-highlighter', name: 'Item Highlighter', desc: 'Markiert neu aufgesammelte Items', group: 'extra' },
  { slug: 'better-advancements', name: 'Better Advancements', desc: 'Übersichtlichere Fortschritte', group: 'extra' },
  { slug: 'armor-hud', name: 'Armor HUD', desc: 'Rüstung als Anzeige im HUD', group: 'extra' },
  { slug: 'overflowing-bars', name: 'Overflowing Bars', desc: 'Saubere Leisten für viel Leben/Rüstung', group: 'extra' },
  { slug: 'raised', name: 'Raised', desc: 'HUD verschieben, Hotbar-Fix', group: 'extra' },
  { slug: 'dynamiccrosshair', name: 'Dynamic Crosshair', desc: 'Fadenkreuz passt sich dem Kontext an', group: 'extra' },
  { slug: 'ok-zoomer', name: 'Ok Zoomer', desc: 'Alternative Zoom-Funktion', group: 'extra' },
  { slug: 'firstperson', name: 'First Person', desc: 'Echte Ego-Perspektive mit Körper', group: 'extra' },
  { slug: 'music-notification', name: 'Music Notification', desc: 'Zeigt den laufenden Musiktitel', group: 'extra' },
  { slug: 'calcmod', name: 'CalcMod', desc: 'Taschenrechner im Chat', group: 'extra' },
  { slug: 'ping-wheel', name: 'Ping Wheel', desc: 'Orte für Mitspieler markieren', group: 'extra' },
  { slug: 'windowed-fullscreen', name: 'Windowed Fullscreen', desc: 'Randloses Vollbild', group: 'extra' },
  { slug: 'notenoughcrashes', name: 'Not Enough Crashes', desc: 'Nach Abstürzen weiterspielen', group: 'extra' },
  { slug: 'auth-me', name: 'Auth Me', desc: 'Sitzung im Spiel erneuern', group: 'extra' },
  { slug: 'controlify', name: 'Controlify', desc: 'Controller-Unterstützung', group: 'extra' },
  { slug: 'midnightcontrols', name: 'MidnightControls', desc: 'Controller & Touch-Steuerung', group: 'extra' },
  // Optik & Sound
  { slug: 'nicer-skies', name: 'Nicer Skies', desc: 'Nebel & funkelnde Sterne am Himmel', group: 'extra' },
  { slug: 'nuit', name: 'Nuit', desc: 'Eigene Himmel aus Ressourcenpaketen', group: 'extra' },
  { slug: 'nuit-interop', name: 'Nuit Interop', desc: 'Nuit zeigt auch OptiFine-Himmel (z. B. Anime-Himmel)', group: 'extra', excludes: ['skyboxify'] },
  { slug: 'skyboxify', name: 'Skyboxify', desc: 'OptiFine-Himmel aus Ressourcenpaketen', group: 'extra', excludes: ['nuit-interop'] },
  { slug: 'chunks-fade-in', name: 'Chunks Fade In', desc: 'Chunks blenden weich ein', group: 'extra' },
  { slug: 'fallingleaves', name: 'Falling Leaves', desc: 'Fallende Blätter', group: 'extra' },
  { slug: 'lambdabettergrass', name: 'LambdaBetterGrass', desc: 'Schöneres Gras & Schnee', group: 'extra' },
  { slug: 'snow-under-trees', name: 'Snow Under Trees', desc: 'Schnee unter Bäumen', group: 'extra' },
  { slug: 'sodium-shadowy-path-blocks', name: 'Shadowy Path Blocks', desc: 'Weiches Licht für Wege & Erde', group: 'extra' },
  { slug: 'ears', name: 'Ears', desc: 'Ohren, Schwänze & mehr am Skin', group: 'extra' },
  { slug: 'cosmetica', name: 'Cosmetica', desc: 'Kostenlose Umhänge & Kosmetik', group: 'extra' },
  // Aufnahme
  { slug: 'replaymod', name: 'Replay Mod', desc: 'Spielszenen aufnehmen & abspielen', group: 'extra' },
  { slug: 'flashback', name: 'Flashback', desc: 'Aufnahmen & Kamerafahrten', group: 'extra' },
];

module.exports = { MOD_CATALOG, GROUPS };
