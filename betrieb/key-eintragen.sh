#!/bin/bash
# Nimmt den API-Key unsichtbar entgegen und legt ihn so ab, dass nur die Werkstatt ihn lesen kann.
set -euo pipefail
echo "API-Key einfügen (rechte Maustaste) und Enter drücken. Die Eingabe bleibt unsichtbar."
read -rs k; echo
k="${k//[[:space:]]/}"
if [[ ! "$k" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]]; then echo "Das sieht nicht nach einem API-Key aus. Es wurde nichts gespeichert."; exit 1; fi
umask 077
printf '%s\n' "$k" > /etc/buero/api-key.neu && mv /etc/buero/api-key.neu /etc/buero/api-key
unset k
echo "Gespeichert. Das Büro erkennt den Key innerhalb von 15 Sekunden."