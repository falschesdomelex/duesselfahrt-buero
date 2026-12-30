#!/bin/bash
# Lässt genau einen SSH-Schlüssel als Partner zu: nur die Verbindung zum Büro, keine Befehle, keine Dateien.
#   partner-zugang.sh <Schlüsselteil AAAA...>   oder   partner-zugang.sh aus
set -euo pipefail
name=buero-partner; heim=/var/lib/buero-partner; liste="$heim/.ssh/authorized_keys"
wert="${1:-}"
if [ "$wert" = aus ]; then
  rm -f "$liste"; pkill -u "$name" 2>/dev/null || true
  echo "Der Partner-Zugang ist gesperrt."; exit 0
fi
[[ "$wert" =~ ^AAAAC3NzaC1lZDI1NTE5[A-Za-z0-9+/]{48}$ ]] || { echo "Das ist kein passender Schlüssel (ssh-ed25519)."; exit 1; }
probe=$(mktemp); trap 'rm -f "$probe"' EXIT
echo "ssh-ed25519 $wert partner" > "$probe"; ssh-keygen -l -f "$probe" >/dev/null || { echo "Der Schlüssel ist beschädigt."; exit 1; }
id "$name" >/dev/null 2>&1 || useradd --system --home-dir "$heim" --shell /usr/sbin/nologin "$name"
usermod -p '*' "$name" # kein Passwort, aber auch nicht gesperrt
# Der Partner darf die eigene Liste lesen, aber nicht ändern.
install -d -o root -g "$name" -m 750 "$heim" "$heim/.ssh"
echo "restrict,port-forwarding,permitopen=\"127.0.0.1:5410\",permitlisten=\"localhost:1\",command=\"/usr/sbin/nologin\" ssh-ed25519 $wert partner" > "$liste.neu"
chown root:"$name" "$liste.neu"; chmod 640 "$liste.neu"; mv "$liste.neu" "$liste"
echo "Der Partner ist freigeschaltet. Er kommt nur ins Büro, nicht auf den Server."
