# Portal und Werkstatt des Büros. Die Umgebung der Agents steht in werkstatt/Dockerfile.
FROM node:26-trixie-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS basis
WORKDIR /app
COPY package.json ./

FROM basis AS portal
COPY server ./server
COPY public ./public
USER 1001:1001
CMD ["node", "server/start.ts"]

FROM basis AS werkstatt
RUN apt-get update && apt-get install -y --no-install-recommends git docker-cli && rm -rf /var/lib/apt/lists/*
COPY werkstatt ./werkstatt
COPY betrieb ./betrieb
CMD ["node", "werkstatt/werkstatt.ts"]
