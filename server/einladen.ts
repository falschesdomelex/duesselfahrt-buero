// Erstellt einen Einmal-Code, mit dem der Inhaber im Browser sein eigenes Passwort setzt: node server/einladen.ts
// Läuft nur auf dem Server, also nur für den, der dort ohnehin Administrator ist. Der Code gilt eine Stunde.
import path from 'node:path';
import { Speicher } from './speicher.ts';
import { neueEinladung } from './app.ts';

const s = new Speicher(path.join(process.env.BUERO_DATEN ?? path.resolve(import.meta.dirname, '..', 'daten'), 'buero.sqlite'));
console.log(neueEinladung(s, 'inhaber', 3_600_000));
s.schliessen();
