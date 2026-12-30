#!/bin/bash
# Richtet Portal und Werkstatt als Dienste ein oder aktualisiert sie. Aufruf als root auf dem Server.
set -euo pipefail
id buero >/dev/null 2>&1 || useradd --system --home-dir /nonexistent --shell /usr/sbin/nologin buero
chown -R root:root /opt/buero && chmod -R a+rX,go-w /opt/buero && chmod 755 /opt/buero/node /opt/buero/betrieb/*.sh
install -d -m 700 /etc/buero
install -d -m 700 /var/lib/buero-werkstatt
docker build -q -t buero-agent /opt/buero/werkstatt >/dev/null
install -m 644 /opt/buero/betrieb/*.service /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q buero-werkstatt buero-portal
systemctl restart buero-werkstatt buero-portal