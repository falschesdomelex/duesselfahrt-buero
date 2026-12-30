#!/bin/bash
# Gibt einen Einmal-Code aus, mit dem der Inhaber sein Passwort selbst festlegt.
exec runuser -u buero -- env BUERO_DATEN=/var/lib/buero-portal /opt/buero/node /opt/buero/server/einladen.ts
