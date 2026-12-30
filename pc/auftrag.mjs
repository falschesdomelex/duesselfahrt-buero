// Meldet einen selbst bearbeiteten Auftrag im Büro als erledigt: node auftrag.mjs fertig 12 "Was sich geändert hat"
import { einstellungen, sende } from './melden.mjs';

const [, , aktion, nr, ...rest] = process.argv, bericht = rest.join(' ').trim();
if (aktion !== 'fertig' || !/^\d+$/.test(nr ?? '') || !bericht) {
  console.error('Aufruf: node auftrag.mjs fertig <Nummer> "<Bericht>"');
  process.exitCode = 2;
} else {
  const { code, d } = await sende(einstellungen(), { fertig: true, auftrag: Number(nr), bericht: bericht.slice(0, 2000) }, 8000);
  if (code === 200) console.log(`Auftrag #${nr} ist im Büro als erledigt gemeldet.`);
  else {
    console.error(code ? `Das Büro hat abgelehnt: ${d.fehler ?? code}` : 'Das Büro ist nicht erreichbar. Ist das Fenster „Büro öffnen“ offen?');
    process.exitCode = 1;
  }
}
