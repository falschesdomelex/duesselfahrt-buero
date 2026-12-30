# Wird von den anderen Skripten eingebunden. Alles läuft als Nutzer ohne Rechte, „d“ ist dessen Docker.
NUTZER=buero-docker ORT=/var/lib/buero-docker GEHEIM=/etc/buero APP=/opt/buero
NR=$(id -u "$NUTZER" 2>/dev/null || true)
als() { (cd "$APP" && runuser -u "$NUTZER" -- env HOME="$ORT" XDG_RUNTIME_DIR="/run/user/$NR" DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$NR/bus" DOCKER_HOST="unix:///run/user/$NR/docker.sock" BUERO_ORT="$ORT" "$@"); }
d() { als docker "$@"; }
