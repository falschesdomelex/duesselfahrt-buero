#!/usr/bin/env bash
# Richtet den frischen Debian-Server ein: Updates, Uhrzeit, SSH nur mit Schlüssel.
# Danach richtet betrieb/einrichten.sh Rootless Docker und das Büro ein.
# Kann mehrfach laufen. Enthält keine Geheimnisse.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Bitte als root ausführen."; exit 1; }
. /etc/os-release
[ "$ID" = debian ] || { echo "Nur für Debian gedacht, gefunden: $ID"; exit 1; }

# Ohne hinterlegten Schlüssel würde die Passwort-Sperre alle aussperren.
grep -q '^ssh-ed25519 ' /root/.ssh/authorized_keys 2>/dev/null \
  || { echo "Kein SSH-Schlüssel hinterlegt. Abbruch, nichts geändert."; exit 1; }

export DEBIAN_FRONTEND=noninteractive
echo "== Updates"
apt-get update -q
apt-get -y -q -o Dpkg::Options::=--force-confold upgrade
apt-get -y -q install git curl unattended-upgrades systemd-timesyncd

echo "== Automatische Sicherheitsupdates"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF

echo "== SSH nur mit Schlüssel"
# 00- wird zuerst gelesen, und bei sshd gilt der erste gefundene Wert.
cat > /etc/ssh/sshd_config.d/00-buero.conf <<'EOF'
PermitRootLogin prohibit-password
PasswordAuthentication no
KbdInteractiveAuthentication no
EOF
sshd -t
systemctl reload ssh

# Namenssuche im lokalen Netz lauscht sonst öffentlich auf Port 5355.
mkdir -p /etc/systemd/resolved.conf.d
printf '[Resolve]\nLLMNR=no\nMulticastDNS=no\n' > /etc/systemd/resolved.conf.d/10-buero.conf
systemctl try-restart systemd-resolved

systemctl enable --now systemd-timesyncd >/dev/null

echo "== Ergebnis"
echo "System:  $PRETTY_NAME, $(nproc) Kerne, $(free -g | awk '/^Mem/{print $2}') GB RAM"
echo "Uhrzeit: synchron=$(timedatectl show -p NTPSynchronized --value)"
sshd -T | grep -E '^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication) '
[ ! -e /var/run/reboot-required ] || echo "Neustart nötig, damit alle Updates aktiv sind."
