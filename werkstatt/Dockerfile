# Arbeitsumgebung eines Agents. Läuft ohne Netz, ohne API-Key und ohne Root-Rechte.
FROM node:26-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
WORKDIR /werkzeug
RUN npm init -y >/dev/null && npm install --ignore-scripts --no-audit --no-fund --save-exact @anthropic-ai/claude-agent-sdk@0.3.358
# Bibliotheken des Spiels liegen in /node_modules und werden von /arbeit aus gefunden.
COPY spiel-pakete/ /spiel-pakete/
RUN cd /spiel-pakete && npm ci --ignore-scripts --no-audit --no-fund && mv node_modules /node_modules && mkdir /node_modules/.vite-temp && rm -rf /spiel-pakete /root/.npm
COPY arbeiter.mjs /werkzeug/
USER 1000:1000
WORKDIR /arbeit
CMD ["node", "/werkzeug/arbeiter.mjs"]
