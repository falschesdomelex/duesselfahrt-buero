// Legt eines der beiden Konten mit eigenem Passwort und Einmalcode an: npm run konto -- inhaber|partner
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { Writable } from 'node:stream';
import { Speicher } from './speicher.ts';
import { hashPasswort, neuesTotpGeheimnis, pruefeTotp } from './auth.ts';
import { zufallsAussehen } from './aussehen.ts';

const rolle = process.argv[2];
if (rolle !== 'inhaber' && rolle !== 'partner') {
  console.error('Aufruf: npm run konto -- inhaber   oder   npm run konto -- partner');
  process.exit(1);
}
let stumm = false;
const aus = new Writable({ write(t, _k, fertig) { if (!stumm) process.stdout.write(t); fertig(); } });
const rl = readline.createInterface({ input: process.stdin, output: aus, terminal: true });
const geheim = async (frage: string) => {
  process.stdout.write(frage);
  stumm = true;
  const w = await rl.question('');
  stumm = false;
  process.stdout.write('\n');
  return w;
};

const name = (await rl.question('Anzeigename: ')).trim().slice(0, 30);
const login = (await rl.question('Anmeldename: ')).trim().toLowerCase();
if (!name || !/^[\p{L}\d._-]{2,30}$/u.test(login)) { console.error('Name oder Anmeldename ist ungültig.'); process.exit(1); }
const passwort = await geheim('Passwort (mindestens 12 Zeichen, wird nicht angezeigt): ');
if (passwort.length < 12) { console.error('Das Passwort ist zu kurz.'); process.exit(1); }
if (passwort !== await geheim('Passwort wiederholen: ')) { console.error('Die Passwörter stimmen nicht überein.'); process.exit(1); }

const totp = neuesTotpGeheimnis();
console.log(`\nDiesen Schlüssel in der Authenticator-App von Hand eintragen (zeitbasiert):\n\n  ${totp.match(/.{4}/g)!.join(' ')}\n`);
if (pruefeTotp(totp, (await rl.question('Angezeigter 6-stelliger Code: ')).replace(/\s/g, '')) === null) {
  console.error('Der Code stimmt nicht. Es wurde nichts gespeichert.');
  process.exit(1);
}
rl.close();

const ordner = process.env.BUERO_DATEN ?? path.resolve(import.meta.dirname, '..', 'daten');
fs.mkdirSync(ordner, { recursive: true });
const s = new Speicher(path.join(ordner, 'buero.sqlite'));
s.kontoSetzen({ login, name, rolle, passwort: hashPasswort(passwort), totp, test: false, aussehen: zufallsAussehen() });
s.schliessen();
console.log(`Konto „${name}“ (${rolle}) ist gespeichert.`);
