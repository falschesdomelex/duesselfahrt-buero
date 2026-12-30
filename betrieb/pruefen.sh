#!/bin/bash
# Prüft Werkstatt und Agents mit nachgestellter API, ohne Kosten und ohne das laufende Büro zu berühren.
set -euo pipefail
. "$(dirname "$0")/umgebung.sh"
trap 'd run --rm --cap-drop ALL --cap-add DAC_OVERRIDE --cap-add FOWNER -v "$ORT:$ORT" buero-werkstatt rm -rf "$ORT/pruefung"' EXIT
als mkdir -p "$ORT/pruefung"
d run --rm --init --read-only --user 0:1001 --cap-drop ALL --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER --security-opt no-new-privileges \
  -v "$ORT/pruefung:$ORT/pruefung" -v "${1:-$ORT/werkstatt/spiel.git}:/archiv.git:ro" -v "/run/user/$NR/docker.sock:/docker.sock" \
  -e DOCKER_HOST=unix:///docker.sock -e PRUEFUNG_ORT="$ORT/pruefung" -e PRUEFUNG_ARCHIV=/archiv.git buero-werkstatt node werkstatt/pruefung/pruefung.mjs
