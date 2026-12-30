#!/bin/bash
# Richtet das Büro mit Rootless Docker ein oder aktualisiert es. Aufruf als root auf dem Server.
#   einrichten.sh            alles, einrichten.sh vorbereiten   nur Docker und Images, ohne das Büro zu starten
set -euo pipefail
. "$(dirname "$0")/umgebung.sh"
export DEBIAN_FRONTEND=noninteractive
fehlt=(); for p in uidmap slirp4netns rootlesskit dbus-user-session docker.io docker-compose; do dpkg -s "$p" >/dev/null 2>&1 || fehlt+=("$p"); done
if [ ${#fehlt[@]} -gt 0 ]; then apt-get update -qq; apt-get install -y -qq --no-install-recommends "${fehlt[@]}" >/dev/null; fi
# Der Docker-Dienst mit root-Rechten wird nicht gebraucht.
systemctl disable -q --now docker.service docker.socket containerd.service 2>/dev/null || true

if [ -z "$NR" ]; then
  useradd --create-home --home-dir "$ORT" --shell /usr/sbin/nologin "$NUTZER"
  NR=$(id -u "$NUTZER")
fi
grep -q "^$NUTZER:" /etc/subuid || { usermod --add-subuids 300000-365535 --add-subgids 300000-365535 "$NUTZER"; }
chown -R root:root "$APP"; chmod -R a+rX,go-w "$APP"; chmod 755 "$APP"/betrieb/*.sh
chmod 700 "$ORT"
# Nummer n im Container ist auf dem Server die Nummer Anfang + n - 1.
ANFANG=$(awk -F: -v n="$NUTZER" '$1==n{print $2; exit}' /etc/subuid); PORTAL=$((ANFANG + 1000))
install -d -o "$NUTZER" -g "$NUTZER" -m 700 "$GEHEIM" "$ORT/werkstatt"
install -d -o "$NUTZER" -g "$NUTZER" -m 711 "$ORT/lauf"
install -d -o "$NUTZER" -g "$PORTAL" -m 750 "$ORT/tor"
install -d -o "$PORTAL" -g "$PORTAL" -m 700 "$ORT/portal"
[ -f "$GEHEIM/.env" ] || install -o "$NUTZER" -g "$NUTZER" -m 600 "$APP/.env.beispiel" "$GEHEIM/.env"
chown "$NUTZER:$NUTZER" "$GEHEIM/.env"; chmod 600 "$GEHEIM/.env"

loginctl enable-linger "$NUTZER"
for _ in $(seq 50); do [ -S "/run/user/$NR/bus" ] && break; sleep 0.2; done
if ! als systemctl --user is-enabled -q docker 2>/dev/null; then
  als env PATH="/usr/share/docker.io/contrib:$PATH" dockerd-rootless-setuptool.sh install --force >/dev/null 2>&1 || true # Der letzte Schritt sucht docker bei Debian am falschen Ort. Ob alles läuft, zeigt sich unten.
fi
als systemctl --user enable -q docker; als systemctl --user start docker
for _ in $(seq 50); do d info >/dev/null 2>&1 && break; sleep 0.2; done
d info --format '{{.SecurityOptions}}' | grep -q rootless || { echo "Docker läuft nicht rootless."; exit 1; }

d build -q -t buero-agent "$APP/werkstatt" >/dev/null
d compose build -q
[ "${1:-}" = vorbereiten ] && { echo "Vorbereitet, noch nicht gestartet."; exit 0; }
d compose up -d --remove-orphans
echo "Das Büro läuft mit Rootless Docker."
