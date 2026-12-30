#!/bin/bash
# Gibt einen Einmal-Code aus, mit dem der Inhaber sein Passwort selbst festlegt.
set -euo pipefail
. "$(dirname "$0")/umgebung.sh"
d exec buero-portal node server/einladen.ts
