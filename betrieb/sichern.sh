#!/bin/bash
# Gibt eine Sicherung des Büros als Archiv auf der Standardausgabe aus. Aufruf durch pc/sichern.ps1.
# Enthält Datenbank, Spielarchiv und Kostenstand, aber nie die .env mit dem API-Key. Das Büro läuft dabei weiter.
set -euo pipefail
. "$(dirname "$0")/umgebung.sh"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
d exec buero-portal node --input-type=module -e "
import { DatabaseSync } from 'node:sqlite'; import fs from 'node:fs';
fs.rmSync('/tmp/sicherung.sqlite', { force: true });
new DatabaseSync('/daten/buero.sqlite', { readOnly: true }).exec(\"VACUUM INTO '/tmp/sicherung.sqlite'\");" >&2 2>/dev/null
d exec buero-portal cat /tmp/sicherung.sqlite > "$T/buero.sqlite"
d exec buero-portal rm /tmp/sicherung.sqlite
als git --git-dir "$ORT/werkstatt/spiel.git" bundle create -q - --all > "$T/spiel.bundle"
for f in kasse.json spiel.git.ausnahmen; do [ ! -f "$ORT/werkstatt/$f" ] || cp "$ORT/werkstatt/$f" "$T/"; done
(cd "$T" && sha256sum -- * > pruefsummen.txt && tar -cz -- *)
