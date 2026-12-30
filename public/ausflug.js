// Kleine Ausflüge der Agents, die gerade nichts zu tun haben: Kaffee holen, aus dem Fenster schauen, Tischtennis, Kinoecke.
// Alles folgt allein aus Uhrzeit und Nummer des Agents. So sehen beide Chefs dasselbe, ohne dass etwas übertragen wird.
const RUNDE = 80_000, GANG = 1.55;
const los = (id, runde, was) => { let s = (id * 7919 + runde * 104729 + was * 1299709) >>> 0; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };

/** Was hat dieser Agent in dieser Runde vor? null heißt: am Platz bleiben. */
export function plan(id, jetzt, ziele) {
  const versatz = Math.floor(los(id, 0, 1) * RUNDE), runde = Math.floor((jetzt + versatz) / RUNDE), seit = (jetzt + versatz) % RUNDE / 1000;
  if (los(id, runde, 2) > 0.42) return null;
  const art = ['kaffee', 'kaffee', 'fenster', 'fenster', 'tisch', 'kino'][Math.floor(los(id, runde, 3) * 6)], liste = art === 'kaffee' ? [ziele.kaffee] : ziele[art], o = liste[Math.floor(los(id, runde, 4) * liste.length)];
  const q = art === 'kaffee' ? [o[0] - los(id, runde, 5) * 0.7, o[1] + (los(id, runde, 6) - 0.5) * 1.6] : o;
  return { schluessel: `${runde}|${art}`, art, seit, ort: q, blick: art === 'tisch' ? o[2] : { kaffee: Math.PI / 2, fenster: Math.PI, kino: -Math.PI / 2 }[art], bleibt: 14 + los(id, runde, 7) * 12 };
}
const laenge = p => p.slice(1).reduce((n, q, i) => n + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
function auf(p, strecke) {
  for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (strecke <= d && d > 0) { const k = strecke / d; return { x: p[i - 1][0] + (p[i][0] - p[i - 1][0]) * k, z: p[i - 1][1] + (p[i][1] - p[i - 1][1]) * k, r: Math.atan2(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), geht: true }; } strecke -= d; }
  return null;
}
/** Wo ist er jetzt? weg ist die Liste der Punkte vom Platz zum Ziel. null heißt: wieder zurück am Platz. */
export function stelle(p, weg) {
  const l = laenge(weg), hin = l / GANG, t = p.seit;
  if (l < 1 || hin * 2 + p.bleibt > RUNDE / 1000 - 1) return null;
  if (t < hin) return { ...(auf(weg, t * GANG) ?? { x: weg.at(-1)[0], z: weg.at(-1)[1], r: p.blick }), k: 0, h: 0 };
  if (t < hin + p.bleibt) { const da = t - hin, k = p.art === 'kaffee' && da > 4 ? (da % 5 > 3.6 ? 2 : 1) : 0; return { x: weg.at(-1)[0], z: weg.at(-1)[1], r: p.blick, k, h: p.art === 'tisch' && da % 7 > 5 ? 5 : p.art === 'kino' && da > p.bleibt - 4 ? 3 : 0 }; }
  const o = auf([...weg].reverse(), (t - hin - p.bleibt) * GANG);
  return o && { ...o, k: p.art === 'kaffee' ? 1 : 0, h: 0 };
}
