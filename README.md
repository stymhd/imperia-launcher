# Imperia Launcher

Hier kannst du nachlesen, was der Imperia Launcher mit deinem Microsoft-Konto und deinem PC macht. Veröffentlicht sind die Teile für Anmeldung, Downloads und Spielstart.

Den Launcher gibt es nur auf [www.stymhd.de/launcher](https://www.stymhd.de/launcher). Andere Downloads sind nicht von uns.

Stand: Launcher 1.1.59. Es sind dieselben Dateien wie im fertigen Launcher.

## Deine Anmeldedaten

Dein Passwort gibst du auf der Anmeldeseite von Microsoft ein (`login.live.com`). Der Launcher öffnet diese Seite in einem eigenen Fenster und wartet, bis Microsoft ihm einen Einmal-Code gibt. Was du eintippst, liest er nicht.

Mit dem Code holt er bei Microsoft, Xbox und Mojang die Anmeldung für Minecraft. Sie wird verschlüsselt auf deinem PC gespeichert und beim Abmelden gelöscht. Dein Passwort speichert er nicht. Der Imperia-Server bekommt weder das Passwort noch die Anmeldung.

Das alles steht in [auth.js](src/core/auth.js). Benutzt wird die Anmeldung danach nur noch an diesen Stellen:

- beim Spielstart, wie bei jedem Minecraft-Launcher ([minecraft.js](src/core/minecraft.js))
- wenn du deinen Skin änderst, direkt bei Mojang ([skin.js](src/core/skin.js))
- wenn der Imperia-Server wissen will, ob du wirklich du bist: Das bestätigt Mojang, so wie beim Betreten jedes Minecraft-Servers (`joinSession` in [auth.js](src/core/auth.js))

## Was heruntergeladen wird

| Was | Woher | Code |
| --- | --- | --- |
| Minecraft und Java | Mojang | [minecraft.js](src/core/minecraft.js), [java.js](src/core/java.js) |
| Fabric | fabricmc.net | [minecraft.js](src/core/minecraft.js) |
| Mods, Ressourcenpakete und Shader | Modrinth | Liste der Mods: [catalog.js](src/core/catalog.js) |
| Updates des Launchers, Ressourcenpaket des Servers | panel.stymhd.de | [updater.js](src/core/updater.js) |

Liefert der Anbieter eine Prüfsumme mit, vergleicht der Launcher die Datei nach dem Download damit ([net.js](src/core/net.js)).

## Was auf deinem PC passiert

- Der Launcher legt alles in `%APPDATA%\.imperia` ab. Der Ordner ist versteckt, damit dort keine fremden Mods landen ([paths.js](src/core/paths.js)).
- Aus dem normalen Minecraft übernimmt er deine Einstellungen und deine gespeicherten Skins.
- In Windows trägt er ein, dass Minecraft auf der schnelleren Grafikkarte laufen soll ([minecraft.js](src/core/minecraft.js)).
- Ist Discord offen, zeigt es an, dass du Imperia spielst ([discord.js](src/core/discord.js)).
- Er startet nicht mit Windows.

## Was der Imperia-Server von dir bekommt

- deinen Spielnamen und deine Minecraft-UUID
- deine Regelwerk-Prüfung: ob du bestanden hast und welche Fragen falsch waren
- was du im Support schreibst
- im Voice-Chat deine Stimme und deine Position im Spiel, das Mikrofon ist nur an, solange Minecraft läuft
- deine IP-Adresse, wie bei jeder Internetverbindung

## Was hier fehlt

Nicht dabei sind die Imperia-Mod, das Ressourcenpaket, der Voice-Chat, die Regelwerk-Prüfung, die Oberfläche und der Schutz vor Cheats. Sonst könnte sich jemand daraus einen Launcher zum Cheaten bauen. Deshalb kannst du aus diesen Dateien auch keinen fertigen Launcher bauen.

## Trotzdem unsicher?

Lade die Setup-Datei vor dem Installieren bei [VirusTotal](https://www.virustotal.com/gui/home/upload) hoch. Dort prüfen sie über 70 Virenscanner. Windows zeigt beim ersten Start eine Warnung, weil der Launcher nicht signiert ist. Fragen beantwortet der [Support](https://www.stymhd.de/support).

Alle Rechte vorbehalten, siehe [LICENSE](LICENSE).
