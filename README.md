# Unser Büro

Virtuelles Büro, in dem KI-Agents am Browserspiel „Düsselfahrt“ arbeiten. Privates Portal für zwei Personen. Stand: Stufe 3, Teamleiter und mehrere Agents.
Ohne API-Key werden Aufträge nur notiert. Geprüft ist alles mit nachgestellten Antworten, noch nicht mit der echten Claude API.

Das Spiel selbst ist nicht Teil dieses Repositorys.

## Einrichten

Voraussetzung auf dem PC: Node.js ab Version 24. Zum Ausprobieren ohne Server und ohne KI reicht `npm start`,
danach http://localhost:5400. Die Zugangsdaten der Testkonten erzeugt der erste Start in `daten/testzugang.txt`.

Für echte Agents braucht es einen eigenen Server mit Debian 13:

1. `server-einrichten.sh` als root ausführen (Updates und Docker).
2. Die Ordner `server`, `public`, `werkstatt`, `betrieb` und `package.json` nach `/opt/buero` kopieren, dazu das
   Programm `node` nach `/opt/buero/node` sowie `package.json` und `package-lock.json` des Spiels nach `werkstatt/spiel-pakete/`.
3. Das Spiel als bare Git-Archiv mit Branch `main` unter `/var/lib/buero-werkstatt/spiel.git` ablegen.
4. `betrieb/einrichten.sh` ausführen. Es baut die Arbeitsumgebung und startet beide Dienste.
5. Auf dem PC `server.beispiel.cmd` als `server.cmd` kopieren und Server, SSH-Schlüssel und Spielordner eintragen.

API-Key, Zugangsdaten, Datenbank und Server-Adresse gehören nie in dieses Repository. `.gitignore` hält sie draußen.

## Öffnen

- **Echtes Büro auf dem Server:** `Büro öffnen.cmd` doppelklicken. Das Fenster offen lassen, der Browser geht auf
  http://localhost:5410. Es gelten die Zugangsdaten des Servers.
- **API-Key eintragen:** `API-Key eintragen.cmd` doppelklicken und den Key einfügen. Er bleibt unsichtbar und liegt
  danach nur auf dem Server.
- **Neuen Spielstand auf den Server bringen:** `Spielstand einspielen.cmd` doppelklicken, am besten vor jedem größeren
  Auftrag. Das Spiel auf dem PC wird nur gelesen. Freigegebene Änderungen aus dem Büro bleiben erhalten.
- **Testbetrieb auf dem PC:** `Büro starten.cmd`, http://localhost:5400. Dort arbeitet keine KI.

## So läuft ein Auftrag

1. Auftrag an den Teamleiter: Er sieht ihn sich an und verteilt ihn, höchstens drei Teilaufgaben. Ein Auftrag direkt an einen
   Agent geht ohne Plan sofort los.
2. Bis zu drei Agents arbeiten gleichzeitig. Jede Datei gehört dabei immer nur einem. Wer warten muss, zeigt worauf.
3. Kommt ein Agent nicht weiter, fragt er den Teamleiter. Bricht eine Aufgabe ab, bekommt sie einen zweiten Versuch.
4. Das Spiel wird zur Probe gebaut, dann prüft der Teamleiter alles zusammen. Bei Mängeln gibt es eine Runde Nacharbeit.
5. Der Inhaber sieht das Ergebnis an und übernimmt es oder nicht. „Übernehmen“ ändert den Stand auf dem Server,
   nicht das Spiel auf dem PC und nichts Öffentliches.

Grenzen: 20 $ im Monat, 4 $ je Auftrag mit allen Teilaufgaben, 45 Minuten je Aufgabe.

## Eigene Konten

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

## Aufbau

- `server/app.ts` Schnittstelle, `auth.ts` Anmeldung, `speicher.ts` Datenbank, `aussehen.ts` Namen und Figuren
- `server/simulation.ts` Testbetrieb, `server/echt.ts` echter Betrieb über die Werkstatt
- `werkstatt/` läuft nur auf dem Server: startet Agents in abgeschotteten Containern, hält den API-Key, zählt die Kosten.
  `anweisungen.ts` sagt den Agents, was sie tun sollen, `sperren.ts` regelt die Dateien, `pruefung/` testet alles auf dem Server
- `betrieb/` Dienste für den Server, `einrichten.sh` richtet sie ein oder aktualisiert sie
- `public/` Oberfläche. `figur.js` und `raum.js` zeichnen das Büro, `punkte.js` die Punktwolken und das Licht
- `test/` automatische Tests, Start mit `npm test`
- `daten/` Datenbank und Testzugang, gehört nicht in ein Repository

Design: schwarz, weiß, feine Linien, Punkte und ein leuchtendes Licht, wie im Spiel. Rot steht nur für Warnungen.
Schrift: Overpass, Lizenz in `public/schrift-lizenz.txt`.

Mit `BUERO_HOST=buero.example.de` läuft der Server für den echten Betrieb hinter HTTPS. Er startet dann
nur, wenn beide Konten ein eigenes Passwort und einen Einmalcode haben.
