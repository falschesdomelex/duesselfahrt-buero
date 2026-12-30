#!/bin/bash
# Nimmt den API-Key unsichtbar entgegen und schreibt ihn in die .env, die nur die Werkstatt lesen kann.
set -euo pipefail
. "$(dirname "$0")/umgebung.sh"
echo "API-Key einfügen (rechte Maustaste) und Enter drücken. Die Eingabe bleibt unsichtbar."
read -rs k; echo
k="${k//[[:space:]]/}"
if [[ ! "$k" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]]; then echo "Das sieht nicht nach einem API-Key aus. Es wurde nichts gespeichert."; exit 1; fi
umask 077
{ grep -v '^ANTHROPIC_API_KEY=' "$GEHEIM/.env" 2>/dev/null || true; printf 'ANTHROPIC_API_KEY=%s\n' "$k"; } > "$GEHEIM/.env.neu"
unset k
chown "$NUTZER:$NUTZER" "$GEHEIM/.env.neu"; mv "$GEHEIM/.env.neu" "$GEHEIM/.env"
echo "Gespeichert. Das Büro erkennt den Key innerhalb von 15 Sekunden."
