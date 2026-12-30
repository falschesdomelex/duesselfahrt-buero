# Unser Büro

Virtuelles, begehbares Büro in 3D, in dem KI-Agents am Browserspiel „Düsselfahrt“ arbeiten. Privates Portal für zwei Personen. Stand: Stufe 4.
Der Ablauf mit Agents ist mit nachgestellten Antworten geprüft, noch nicht mit der echten Claude API.

Das Spiel selbst ist nicht Teil dieses Repositorys.

## Einrichten

Voraussetzung auf dem PC: Node.js ab Version 24. Zum Ausprobieren ohne Server und ohne KI reicht `npm start`,
danach http://localhost:5400. Die Zugangsdaten der Testkonten erzeugt der erste Start in `daten/testzugang.txt`.

Für echte Agents braucht es einen eigenen Server mit Debian 13:

1. `server-einrichten.sh` als root ausführen (Updates, SSH nur mit Schlüssel).
2. Die Ordner `server`, `public`, `werkstatt`, `betrieb` sowie `Dockerfile`, `compose.yaml`, `.dockerignore`, `.env.beispiel` und
   `package.json` nach `/opt/buero` kopieren, dazu `package.json` und `package-lock.json` des Spiels nach `werkstatt/spiel-pakete/`.
3. `betrieb/einrichten.sh vorbereiten` ausführen. Es legt den Nutzer `buero-docker` an, richtet Rootless Docker ein und baut die Images.
4. Das Spiel als bare Git-Archiv mit Branch `main` unter `/var/lib/buero-docker/werkstatt/spiel.git` ablegen (Besitzer `buero-docker`),
   dann `betrieb/einrichten.sh`. Dasselbe Skript spielt später neue Versionen ein. `betrieb/pruefen.sh` testet alles ohne Kosten.
5. Auf dem PC `server.beispiel.cmd` als `server.cmd` kopieren und Server, SSH-Schlüssel und Spielordner eintragen.

API-Key, Zugangsdaten, Datenbank und Server-Adresse gehören nie in dieses Repository. `.gitignore` hält sie draußen.

### Rootless Docker und .env

Docker läuft unter `buero-docker`, einem Nutzer ohne Rechte. Bricht etwas aus einem Container aus, ist es auf dem Server nur dieser
Nutzer, nicht root. Zwei Container laufen dauerhaft, die Agents bekommen je einen eigenen ohne Netz:

| Container | Internet | API-Key | Docker |
|---|---|---|---|
| `buero-portal` (Webseite, Datenbank) | nein | nein | nein |
| `buero-werkstatt` (startet Agents, zählt Kosten) | ja | ja | ja, rootless |
| je Auftrag ein Agent | nein | nein | nein |

Der API-Key steht nur in `/etc/buero/.env` auf dem Server (Rechte 600). Daten liegen in `/var/lib/buero-docker`.

### root nur über Tailscale

`betrieb/tailscale.sh` installiert Tailscale und erlaubt root danach nur noch aus dem privaten Netz, weiterhin nur mit SSH-Schlüssel.
Die Schritte stehen oben im Skript. Vorher mit `passwd` ein root-Passwort setzen: Es gilt nur an der Konsole des Anbieters, über SSH
bleiben Passwörter aus. In der Tailscale-Verwaltung beim Server „Disable key expiry“ wählen, sonst endet der Zugang nach 180 Tagen.

## Öffnen

- **Echtes Büro auf dem Server:** `Büro öffnen.cmd` doppelklicken. Das Fenster offen lassen, der Browser geht auf
  http://localhost:5410. Es gelten die Zugangsdaten des Servers.
- **API-Key eintragen:** `API-Key eintragen.cmd` doppelklicken und den Key einfügen. Er bleibt unsichtbar und liegt
  danach nur auf dem Server.
- **Neuen Spielstand auf den Server bringen:** `Spielstand einspielen.cmd` doppelklicken, am besten vor jedem größeren
  Auftrag. Das Spiel auf dem PC wird nur gelesen. Freigegebene Änderungen aus dem Büro bleiben erhalten.
- **Testbetrieb auf dem PC:** `Büro starten.cmd`, http://localhost:5400. Dort arbeitet keine KI.

## Sicherung

`Sicherung einrichten.cmd` legt auf dem PC eine tägliche Aufgabe an (18 Uhr, wird nachgeholt, wenn der PC aus war). Sie holt Datenbank,
Spielarchiv und Kostenstand vom Server nach `%USERPROFILE%\Buero-Sicherung`, prüft jede Datei und behält die letzten 14 Stände.
Der API-Key ist absichtlich nicht dabei. Klappt es mehr als 3 Tage nicht, erscheint ein Hinweis. Verlauf: `protokoll.txt`.

Zurückspielen auf dem Server: Archiv auspacken, Büro mit `docker compose down` anhalten, `buero.sqlite` nach
`/var/lib/buero-docker/portal/` legen (alte `-wal`- und `-shm`-Dateien entfernen), das Spielarchiv mit
`git clone --mirror spiel.bundle spiel.git` nach `/var/lib/buero-docker/werkstatt/`, dann `betrieb/einrichten.sh`. Besitzer wie vorher.

## Im Büro herumlaufen

Der Kippschalter oben links wechselt zwischen der flachen Ansicht (2D) und dem begehbaren Raum (3D).

| Eingabe | Wirkung |
|---|---|
| `W` `A` `S` `D` oder Pfeiltasten | laufen, mit `Umschalt` rennen |
| Ziehen mit der Maus, Mausrad | umsehen, näher und weiter weg |
| Klick auf den Boden, eine Person oder ein Schild | dorthin laufen, Personen gleich ansprechen |
| `E` | ansprechen, noch einmal `E` zum Schreiben; hinsetzen, Kaffee holen, Skateboard nehmen, Lichtschalter und alles andere benutzen |
| `Q` | die zweite Möglichkeit, zum Beispiel mit einem Agent reden, trinken oder aufstehen |
| Leertaste | springen, auch auf dem Skateboard |
| `F`, `0` bis `9` | Emotes: Auswahl öffnen oder direkt loslegen |
| `Escape` | zurück aus dem Textfeld, dem Automaten oder der Übersicht |

Auf dem Handy gibt es dafür ein Steuerkreuz und Knöpfe. Sind beide im 3D-Raum, sehen sie sich live laufen, sitzen und winken.
Der Server merkt sich diese Orte nur im Speicher, solange die Verbindung besteht. In der Datenbank stehen sie nicht.

### Was es dort gibt

- **Kinoecke:** Hinsetzen und `E` drücken, YouTube-Link einfügen. Beide sehen dasselbe Video zur selben Zeit. Es läuft über das
  YouTube-Konto, das im Browser angemeldet ist, sofern der Browser das in eingebetteten Videos zulässt. Videos, die nur auf YouTube
  laufen dürfen, bleiben gesperrt. `frame-src` in der Sicherheitsregel erlaubt dafür genau `www.youtube.com`.
- **Regal:** In beiden Eckbüros stehen alle Berichte, je Monat ein Buch.
- **To-do-Liste:** Am eigenen Schreibtisch hinsetzen und `E` drücken. Nur für die beiden Chefs, das Team und Claude sehen sie nicht.
- **Sprechen:** Der Browser wandelt Worte in Text um, Chrome schickt den Ton dafür an Google. Die Agents antworten mit Browserstimmen.
  Ohne API-Key wissen sie nur, was im Büro steht (`server/plausch.ts`), und sagen es, wenn eine Frage mehr braucht.
- **Musik und Geräusche** entstehen im Browser und lassen sich unter „Ton“ einzeln abschalten.

Licht, Klimaanlage und Fernseher merkt sich der Server nur im Speicher, die To-do-Liste steht in der Datenbank.

## Ohne API-Key

Beide können sofort Aufträge schicken. Jeder wartet, bis der Inhaber ihn bestätigt:

1. In „Einsicht“ den Auftrag lesen und auf „Bestätigen“ klicken, oder auf „Ablehnen“. Mehr ist erst einmal nicht nötig.
2. Bestätigtes sammelt sich. „Alle in einem Chat starten“ öffnet die Claude-App mit allen Aufträgen (`claude://code/new`),
   „Für offenen Chat kopieren“ nimmt sie in eine Sitzung mit, die schon läuft.
3. Claude arbeitet auf dem PC des Inhabers und meldet das Ergebnis zurück (siehe nächster Abschnitt). Sonst „Erledigt melden“.

Das Büro startet dabei nie von allein eine Sitzung über das Claude-Abo. Ein Abo ist nur für den eigenen Gebrauch, automatische
Aufträge anderer brauchen einen API-Key. Sobald er eingetragen ist, genügt „Bestätigen“, und das Team fängt ohne Chat an.

## Eigene Claude-Sitzungen zeigen

`node pc/einrichten.mjs "Name=C:\Pfad\zum\Projekt"` trägt Hooks in `~/.claude/settings.json` ein und gibt einen Prüfwert aus. Auf dem
Server erlaubt `node server/pctoken.ts <Prüfwert>` genau diesen PC (im Container `buero-portal`). Das Büro zeigt dann Projekt,
Tätigkeit und Dateiname. Eingaben, Befehle und Inhalte bleiben auf dem PC, andere Ordner heißen nur „Anderes Projekt“, und
Dateien mit Geheimnissen erscheinen als „geschützte Datei“. `node pc/einrichten.mjs entfernen` nimmt die Hooks wieder heraus.

## Das Team als Subagents in Claude

Ist ein PC verbunden, legt der Hook alle Agents des Büros als Subagents an (`~/.claude/agents/buero-….md`). Einstellen, Umbenennen und
Entfernen im Büro kommt mit der nächsten Eingabe in Claude an, von Hand mit `node ~/.duesselfahrt-buero/team.mjs`. In einer Sitzung
ruft man sie mit `@agent-buero-vorname-nachname`, bei Büro-Aufträgen kennt Claude das Team von selbst. Arbeitet jemand, zeigt der
Schreibtisch Tätigkeit und Dateiname. Nach dem allerersten Verbinden eine neue Claude-Sitzung öffnen, laufende sehen die Agents nicht.

- Vom Server kommen nur Nummer, Name und Rolle. Was die Subagents dürfen und sollen, steht in `pc/team.mjs` auf dem PC.
- Sie arbeiten in der Sitzung des Inhabers und über dessen Abo. Das Büro startet sie nie von allein.
- Ein Lauf mit API-Key geht in der Anzeige vor. Eigene Dateien in `~/.claude/agents` bleiben unberührt.

## Partner einladen

1. Dem Partner den Ordner `partner` schicken, ergänzt um `server.cmd` (`set "BUERO_PARTNER=buero-partner@server.example"`) und
   `bekannt.txt` (Zeile des Servers aus `known_hosts`).
2. Er entpackt ihn, startet `Büro öffnen.cmd` und schickt die angezeigte Zeile zurück. Sie ist nicht geheim.
3. Der Inhaber startet `Partner freischalten.cmd` und fügt sie ein. Dieser Zugang führt nur ins Büro, nicht auf den Server.
4. Im Büro unter „Konto“ einen Einladungscode erstellen. Damit setzt der Partner sein eigenes Passwort.

`betrieb/partner-zugang.sh aus` sperrt den Zugang wieder.

## So läuft ein Auftrag mit API-Key

1. Auftrag an den Teamleiter: Er sieht ihn sich an und verteilt ihn, höchstens drei Teilaufgaben. Ein Auftrag direkt an einen
   Agent geht ohne Plan sofort los.
2. Bis zu drei Agents arbeiten gleichzeitig. Jede Datei gehört dabei immer nur einem. Wer warten muss, zeigt worauf.
3. Kommt ein Agent nicht weiter, fragt er den Teamleiter. Bricht eine Aufgabe ab, bekommt sie einen zweiten Versuch.
4. Das Spiel wird zur Probe gebaut, dann prüft der Teamleiter alles zusammen. Bei Mängeln gibt es eine Runde Nacharbeit.
5. Der Inhaber sieht das Ergebnis an und übernimmt es oder nicht. „Übernehmen“ ändert den Stand auf dem Server,
   nicht das Spiel auf dem PC und nichts Öffentliches.

Grenzen: 20 $ im Monat, 4 $ je Auftrag mit allen Teilaufgaben, 45 Minuten je Aufgabe.

## Eigene Konten

Ohne öffentliche Adresse setzt der Inhaber sein Passwort mit `Meine Anmeldedaten.cmd` im Browser, der Partner mit seinem Einladungscode.
Anmelden geht mit dem angezeigten Namen. Für den öffentlichen Betrieb gilt:

`npm run konto -- inhaber` und `npm run konto -- partner` ersetzen das jeweilige Testkonto durch ein
eigenes mit Passwort und Einmalcode. Es gibt immer höchstens ein Konto je Rolle.

## Rechte

| Aktion | Inhaber | Partner |
|---|---|---|
| Aufträge und Nachrichten schicken | ja | ja |
| Agents einstellen und bearbeiten | ja | ja |
| Not-Aus auslösen, Auftrag abbrechen | ja | ja |
| Nach Not-Aus wieder freigeben | ja | nein |
| Agents entfernen | ja | nein |
| Ergebnis eines Agents ins Spiel übernehmen | ja | nein |
| Aufträge selbst bearbeiten, Partner einladen | ja | nein |

## Aufbau

- `server/app.ts` Schnittstelle, `auth.ts` Anmeldung, `speicher.ts` Datenbank, `aussehen.ts` Namen und Figuren
- `server/simulation.ts` Testbetrieb, `server/echt.ts` echter Betrieb über die Werkstatt
- `werkstatt/` läuft nur auf dem Server: startet Agents in abgeschotteten Containern, hält den API-Key, zählt die Kosten.
  `anweisungen.ts` sagt den Agents, was sie tun sollen, `sperren.ts` regelt die Dateien, `pruefung/` testet alles auf dem Server
- `Dockerfile`, `compose.yaml` Container des Büros, `betrieb/` Skripte für den Server: `einrichten.sh` richtet alles ein oder aktualisiert es
- `public/` Oberfläche. `buero3d.js` ist der begehbare Raum, `etage.js` der Grundriss mit den Möbeln, `laufen.js`
  Wege und Hindernisse, `automat.js` das kleine Spiel im Automaten, `bauteile3d.js` Figuren und Schreibtische. `figur.js` und `raum.js` zeichnen die flache Ansicht,
  `punkte.js` die Punktwolken und das Licht. Three.js liegt bei, Lizenz in `three.LICENSE.txt`
- `pc/` Hooks für die eigenen Claude-Sitzungen und das Team als Subagents (Anzeige dazu in `server/pcteam.ts`), `partner/` Startdatei für den Partner
- `test/` automatische Tests, Start mit `npm test`
- `daten/` Datenbank und Testzugang, gehört nicht in ein Repository

Design: schwarz, weiß, feine Linien, Punkte und ein leuchtendes Licht, wie im Spiel. Rot steht nur für Warnungen.
Schrift: Overpass, Lizenz in `public/schrift-lizenz.txt`.

Mit `BUERO_HOST=buero.example.de` läuft der Server für den echten Betrieb hinter HTTPS. Er startet dann
nur, wenn beide Konten ein eigenes Passwort und einen Einmalcode haben.
