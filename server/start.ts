// Startet das Büro. Ohne weitere Angaben nur auf diesem Rechner erreichbar.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Speicher } from './speicher.ts';
import { erstelleApp } from './app.ts';
import { hashPasswort } from './auth.ts';
import { zufallsAussehen } from './aussehen.ts';
import { testdaten } from './simulation.ts';
import { Echtbetrieb, ersteBesetzung, verstaerke } from './echt.ts';

const wurzel = path.resolve(import.meta.dirname, '..');
const datenOrdner = process.env.BUERO_DATEN ?? path.join(wurzel, 'daten');
const port = Number(process.env.PORT ?? 5400);
const NAMEN = { inhaber: process.env.BUERO_INHABER ?? 'Inhaber', partner: process.env.BUERO_PARTNER ?? 'Partner' };
const host = process.env.BUERO_HOST; // gesetzt = öffentlich hinter HTTPS
const lauscht = process.env.BUERO_LAUSCHT ?? '127.0.0.1'; // Im Container 0.0.0.0, nach außen gibt Docker den Port nur an localhost weiter
const werkstatt = process.env.BUERO_WERKSTATT; // Socket der Werkstatt, gesetzt = echte Agents
fs.mkdirSync(datenOrdner, { recursive: true });

const speicher = new Speicher(path.join(datenOrdner, 'buero.sqlite'));

if (host) {
  const k = speicher.konten();
  if (k.length !== 2 || k.some(x => x.test || !x.totp)) {
    console.error('Start abgebrochen: Im echten Betrieb brauchen beide Konten ein eigenes Passwort und einen Einmalcode.');
    console.error('Bitte zuerst ausführen: npm run konto -- inhaber   und   npm run konto -- partner');
    process.exit(1);
  }
} else {
  // Lokal: fehlende Konten als Testkonten mit zufälligem Passwort anlegen.
  const zugang = path.join(datenOrdner, 'testzugang.txt');
  for (const rolle of ['inhaber', 'partner'] as const) {
    if (speicher.konten().some(k => k.rolle === rolle)) continue;
    const passwort = randomBytes(9).toString('base64url');
    speicher.kontoSetzen({
      login: rolle, name: NAMEN[rolle], rolle,
      passwort: hashPasswort(passwort), totp: null, test: true, aussehen: zufallsAussehen(),
    });
    if (!fs.existsSync(zugang)) fs.writeFileSync(zugang, 'Testkonten, gelten nur lokal auf diesem Rechner\r\n\r\n');
    fs.appendFileSync(zugang, `Konto: ${rolle}\r\nPasswort: ${passwort}\r\n\r\n`);
  }
}
if (!speicher.agents().length) (werkstatt ? ersteBesetzung : testdaten)(speicher);
else if (werkstatt) verstaerke(speicher);

const app = erstelleApp({ speicher, oeffentlich: path.join(wurzel, 'public'), lokal: !host, host,
  ...(werkstatt && { betrieb: (s, aus) => new Echtbetrieb(s, aus, werkstatt) }) });
app.server.on('error', (e: NodeJS.ErrnoException) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} ist belegt. Vermutlich läuft das Büro schon: http://localhost:${port}` : e);
  process.exit(1);
});
app.server.listen(port, lauscht, () => {
  console.log(`Büro läuft: http://localhost:${port}`);
  if (!host) console.log(`Testzugang: ${path.join(datenOrdner, 'testzugang.txt')}`);
});
for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, async () => { await app.beenden(); speicher.schliessen(); process.exit(0); });
}
