#!/bin/bash
# Nimmt den Spielstand vom PC als Archiv über die Standardeingabe entgegen. Aufruf durch „Spielstand einspielen.cmd“.
# Freigegebene Änderungen aus dem Büro bleiben erhalten. Lässt sich der neue Stand nicht bauen, ändert sich nichts.
set -euo pipefail
. "$(dirname "$0")/umgebung.sh"
N=$ORT/werkstatt/neuer-stand P=/opt/buero/werkstatt/spiel-pakete
exec 9>/run/lock/buero-einspielen
flock -n 9 || { echo "Es läuft schon eine Übertragung."; exit 1; }
trap 'rm -rf "$N"' EXIT
rm -rf "$N"; als mkdir -m 700 "$N"
als tar -xz --no-same-owner --no-same-permissions -C "$N" || { echo "Die Übertragung war unvollständig. Es wurde nichts geändert."; exit 1; }
[ -f "$N/index.html" ] && [ -f "$N/package.json" ] && [ -d "$N/src" ] || { echo "Das sieht nicht nach dem Spiel aus. Es wurde nichts geändert."; exit 1; }
if ! cmp -s "$N/package-lock.json" "$P/package-lock.json" || ! cmp -s "$N/package.json" "$P/package.json"; then
  echo "Die Bibliotheken des Spiels haben sich geändert, die Arbeitsumgebung wird erneuert."
  cp -a "$P" "$P.alt"
  cp "$N/package.json" "$N/package-lock.json" "$P/"
  if d build -q -t buero-agent /opt/buero/werkstatt >/dev/null; then rm -rf "$P.alt"
  else rm -rf "$P"; mv "$P.alt" "$P"; echo "Das hat nicht geklappt. Es wurde nichts geändert."; exit 1; fi
fi
echo "Der Spielstand wird geprüft und gebaut, das dauert etwa eine Minute ..."
d exec buero-werkstatt node betrieb/einspielen.mjs
