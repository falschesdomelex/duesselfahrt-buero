// Erlaubt genau einem PC, sich im Büro zu melden: node server/pctoken.ts <Prüfwert von pc/einrichten.mjs | aus>
import path from 'node:path';
import { Speicher } from './speicher.ts';

const wert = process.argv[2] ?? '';
if (wert !== 'aus' && !/^[a-f0-9]{64}$/.test(wert)) { console.error('Aufruf: node server/pctoken.ts <Prüfwert | aus>'); process.exit(1); }
const s = new Speicher(path.join(process.env.BUERO_DATEN ?? path.resolve(import.meta.dirname, '..', 'daten'), 'buero.sqlite'));
s.wertSetzen('pc_token', wert === 'aus' ? '' : wert);
s.schliessen();
console.log(wert === 'aus' ? 'Kein PC darf sich mehr melden.' : 'Der PC ist verbunden.');
