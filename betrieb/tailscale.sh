#!/bin/bash
# root nur noch über Tailscale. Aufruf als root auf dem Server, der Reihe nach:
#   tailscale.sh installieren   Paket aus der offiziellen Quelle, noch ohne Verbindung
#   tailscale.sh anmelden       zeigt einen Link, den der Inhaber im Browser öffnet
#   tailscale.sh sperren        root nur noch über Tailscale, geht nur aus einer Verbindung über Tailscale heraus
#   tailscale.sh bestaetigen    aus einer NEUEN Verbindung, sonst nimmt der Server die Sperre nach 5 Minuten zurück
#   tailscale.sh oeffnen        Sperre aufheben (zum Beispiel an der Konsole des Anbieters)
# Der Partner-Zugang bleibt, wie er ist: öffentliches SSH, nur bis ins Büro.
set -euo pipefail
SPERRE=/etc/ssh/sshd_config.d/00-a-tailscale.conf # vor 00-buero.conf, denn bei sshd gilt der erste Wert
NETZ=100.64.0.0/10
aus_tailscale() { [[ "${SSH_CONNECTION:-}" =~ ^100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\. ]]; }
root_darf() { sshd -T -C "user=root,host=x,addr=$1,laddr=$2" | awk '$1=="permitrootlogin"{print $2}'; }

case "${1:-}" in
installieren)
  . /etc/os-release
  if ! command -v tailscale >/dev/null; then
    q=https://pkgs.tailscale.com/stable/debian/$VERSION_CODENAME
    curl -fsSL "$q.noarmor.gpg" -o /usr/share/keyrings/tailscale-archive-keyring.gpg
    curl -fsSL "$q.tailscale-keyring.list" -o /etc/apt/sources.list.d/tailscale.list
    apt-get update -qq; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq tailscale >/dev/null
  fi
  systemctl enable -q --now tailscaled
  echo "Tailscale $(tailscale version | head -1) ist installiert, aber noch nicht angemeldet." ;;
anmelden)
  tailscale up --accept-dns=false --hostname=buero
  echo "Angemeldet. Adresse des Servers im privaten Netz: $(tailscale ip -4)" ;;
sperren)
  aus_tailscale || { echo "Diese Verbindung läuft nicht über Tailscale. Es wurde nichts geändert."; exit 1; }
  [ "$(passwd -S root | awk '{print $2}')" = P ] || { echo "root hat kein Passwort, die Konsole des Anbieters wäre als Notzugang nutzlos. Bitte zuerst: passwd. Es wurde nichts geändert."; exit 1; }
  ip=$(tailscale ip -4)
  printf 'PermitRootLogin no\nMatch User root Address %s LocalAddress %s\n  PermitRootLogin prohibit-password\n' "$NETZ" "$ip" > "$SPERRE"
  if ! sshd -t || [ "$(root_darf 203.0.113.9 203.0.113.1)" != no ] || [ "$(root_darf 100.100.1.1 "$ip")" = no ]; then
    rm -f "$SPERRE"; echo "Die Einstellung greift nicht wie gewünscht. Es wurde nichts geändert."; exit 1
  fi
  systemctl stop buero-ssh-rueckweg.timer 2>/dev/null || true
  systemd-run -q --unit=buero-ssh-rueckweg --on-active=5min /bin/sh -c "rm -f $SPERRE; systemctl reload ssh"
  systemctl reload ssh
  echo "root kommt nur noch über Tailscale herein. Bitte innerhalb von 5 Minuten aus einer neuen Verbindung bestätigen." ;;
bestaetigen)
  aus_tailscale && [ -f "$SPERRE" ] || { echo "Nichts zu bestätigen, oder diese Verbindung läuft nicht über Tailscale."; exit 1; }
  systemctl stop buero-ssh-rueckweg.timer 2>/dev/null || true
  echo "Die Sperre bleibt dauerhaft." ;;
oeffnen)
  rm -f "$SPERRE"; systemctl reload ssh; echo "root kommt wieder mit Schlüssel über die öffentliche Adresse herein." ;;
*) sed -n '2,8p' "$0"; exit 1 ;;
esac
