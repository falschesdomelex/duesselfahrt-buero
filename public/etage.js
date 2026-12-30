// Die Etage: ein großer Raum mit Chefbüros am Fenster, Teamleiter in der Mitte, Sofaecke, Kaffeebar und den Plätzen der Agents.
import * as T from './three.module.min.js';
import { Bauer, FARBEN, deko, lage, leinwand, pflanze, punktstoff, skyline, wolke } from './bauteile3d.js';

const { WAND, STAHL, HOLZ } = FARBEN;
export const NORD = -10.6, WEIT = 16, HOCH = 2.64, CHEF = [7.4, 4.8], LEITUNG = [8, 4.3], AGENT = [4.6, 4.1];
const SPALTEN = 4, ERSTE = 9.4, REIHE = 6.4;
export const ORT_CHEF = [[-6.6, -8.1], [6.6, -8.1]], ORT_LEITUNG = [0, 2.2];
export const platz = i => [(i % SPALTEN - (SPALTEN - 1) / 2) * 6.4, ERSTE + Math.floor(i / SPALTEN) * REIHE];
/** Südwand: hinter der letzten Reihe bleibt Platz zum Laufen. */
export const sued = anzahl => ERSTE + (Math.ceil(anzahl / SPALTEN) - 1) * REIHE + AGENT[1] / 2 + 3.4;

/** Baut alles, was fest steht. anzahl zählt den freien Platz mit. */
export function baueEtage(anzahl, linien, feinpunkte) {
  const S = sued(anzahl), tiefe = S - NORD, mitte = (S + NORD) / 2, b = new Bauer(), kaesten = [], sitze = [], punkte = [], leds = [];
  const zu = (x, z, bx, tz) => kaesten.push([x - bx / 2, z - tz / 2, x + bx / 2, z + tz / 2]);
  const teile = [], unten = -7;

  // ---- Boden und Wände. Wände haben nur innen eine Fläche, von außen schaut die Kamera hindurch.
  b.kasten(WEIT * 2, 6.6, tiefe, '#131316', 0, unten, mitte, 0.55).kasten(WEIT * 2, 0.38, tiefe, '#18181c', 0, -0.4, mitte, 0.8);
  for (let x = -14; x <= 14; x += 2) b.strich(0.1, [x, -0.012, NORD], [x, -0.012, S]);
  for (let z = -10; z < S; z += 2) b.strich(0.1, [-WEIT, -0.012, z], [WEIT, -0.012, z]);
  const wand = (breite, x, z, ry) => b.teil(new T.PlaneGeometry(breite, HOCH), WAND, lage(x, HOCH / 2, z, { ry }));
  wand(tiefe, -WEIT, mitte, Math.PI / 2); wand(tiefe, WEIT, mitte, -Math.PI / 2); wand(WEIT * 2, 0, S, Math.PI);
  b.strich(0.7, [-WEIT, HOCH, NORD], [-WEIT, HOCH, S], [WEIT, HOCH, S], [WEIT, HOCH, NORD]).strich(0.5, [-WEIT, 0, NORD], [-WEIT, 0, S], [WEIT, 0, S], [WEIT, 0, NORD]);
  for (const x of [-WEIT, WEIT]) b.strich(0.6, [x, 0, NORD], [x, HOCH, NORD]).strich(0.6, [x, 0, S], [x, HOCH, S]);
  // Fensterfront zwischen und neben den Chefbüros
  const g = CHEF[0] / 2, scheiben = [[-WEIT, ORT_CHEF[0][0] - g], [ORT_CHEF[0][0] + g, ORT_CHEF[1][0] - g], [ORT_CHEF[1][0] + g, WEIT]];
  for (const [x0, x1] of scheiben) {
    const w = x1 - x0, x = (x0 + x1) / 2, n = Math.max(2, Math.round(w / 1.5));
    b.kasten(w, 0.4, 0.12, WAND, x, 0, NORD + 0.06, 0.6).kasten(w, 0.09, 0.14, '#2b2b31', x, HOCH - 0.09, NORD + 0.06, 0.8);
    for (let i = 0; i <= n; i++) b.kasten(0.06, HOCH - 0.49, 0.09, '#2b2b31', x0 + 0.03 + (w - 0.06) / n * i, 0.4, NORD + 0.06, 0.7);
  }

  // ---- Möbel. seite: wohin man beim Sitzen schaut (0 = Süden, PI = Norden, PI/2 = Osten)
  const gedreht = (x, z, seite) => { const c = Math.round(Math.cos(seite)), s = Math.round(Math.sin(seite)); return { ort: (u, v) => [x + u * c + v * s, z - u * s + v * c], masz: (bu, tv) => (c ? [bu, tv] : [tv, bu]) }; };
  const sofa = (x, z, lang, seite) => {
    const d = gedreht(x, z, seite), k = (u, v, bu, tv, y, h, f, l = 0.55) => { const [px, pz] = d.ort(u, v), [bx, bz] = d.masz(bu, tv); b.kasten(bx, h, bz, f, px, y, pz, l); };
    k(0, 0, lang, 0.92, 0.08, 0.28, '#2b2b31'); k(0, -0.38, lang, 0.2, 0.36, 0.48, '#303037');
    for (const s of [-1, 1]) k(s * (lang / 2 + 0.09), 0, 0.18, 0.92, 0.06, 0.58, '#303037');
    const n = Math.round(lang / 1.05);
    for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * lang / n; k(u, 0.08, lang / n - 0.05, 0.72, 0.36, 0.09, '#3a3a42', 0.4); const [sx, sz] = d.ort(u, 0.1), [vx, vz] = d.ort(u, 0.95); sitze.push({ x: sx, z: sz, r: seite, y: -0.02, vor: [vx, vz] }); }
    zu(x, z, ...d.masz(lang + 0.36, 0.95));
  };
  const L = [-11.6, 1.4];
  sofa(L[0], L[1] - 2.5, 3.3, 0); sofa(L[0] - 3.1, L[1] + 0.3, 3.3, Math.PI / 2);
  b.teil(new T.CylinderGeometry(0.75, 0.75, 0.05, 32), HOLZ, lage(L[0], 0.4, L[1] - 0.2), 0.85).kasten(0.1, 0.38, 0.1, STAHL, L[0], 0, L[1] - 0.2, 0.3);
  deko(b, 'tasse', L[0] - 0.3, 0.425, L[1] - 0.05); deko(b, 'tasse', L[0] + 0.25, 0.425, L[1] - 0.35); deko(b, 'buecher', L[0] + 0.1, 0.425, L[1] + 0.15);
  zu(L[0], L[1] - 0.2, 1.1, 1.1);
  for (let i = 0; i < 5; i++) { const r = 2.5 - i * 0.42, n = Math.round(r * 44); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; punkte.push([L[0] + Math.cos(a) * r, 0.01, L[1] - 0.2 + Math.sin(a) * r, 0.5 - i * 0.07]); } }
  const topf = (x, z, gr, saat) => { pflanze(b, x, 0, z, gr, saat); zu(x, z, 0.4 * gr, 0.4 * gr); };
  topf(L[0] - 3.1, L[1] - 2.6, 1.25, 5); topf(L[0] + 2.5, L[1] - 2.7, 1.1, 8);
  // Spielautomat an der Westwand
  const ax = -WEIT + 0.5, az = L[1] + 3.6;
  b.kasten(0.8, 1.75, 0.78, '#1d1d22', ax, 0, az, 0.8).kasten(0.42, 0.07, 0.74, '#2e2e35', ax + 0.5, 0.92, az, 0.7).kugel('#ff5a4d', ax + 0.55, 1.08, az - 0.18, 0.045).kasten(0.02, 0.1, 0.02, STAHL, ax + 0.55, 0.98, az - 0.18, 0);
  zu(ax + 0.1, az, 1.2, 0.9);

  // ---- Kaffeebar an der Ostseite
  const K = [11.3, 1.2];
  b.kasten(3.6, 1.0, 0.75, '#1f1f24', K[0], 0, K[1], 0.6).kasten(3.8, 0.06, 0.95, HOLZ, K[0], 1.0, K[1], 0.9); zu(K[0], K[1], 3.8, 0.95);
  for (let i = -1; i <= 1; i++) {
    const x = K[0] + i * 1.1, z = K[1] + 1.05;
    b.teil(new T.CylinderGeometry(0.22, 0.22, 0.07, 20), '#3a3a42', lage(x, 0.68, z), 0.7).kasten(0.06, 0.64, 0.06, STAHL, x, 0, z, 0.3).teil(new T.CylinderGeometry(0.2, 0.22, 0.03, 18), STAHL, lage(x, 0.015, z), 0.4);
    zu(x, z, 0.3, 0.3); sitze.push({ x, z, r: Math.PI, y: 0.24, vor: [x, z + 0.75] });
  }
  const kx = WEIT - 0.45;
  b.kasten(0.8, 0.9, 4.6, '#1f1f24', kx, 0, K[1] - 0.2, 0.6).kasten(0.84, 0.05, 4.7, HOLZ, kx, 0.9, K[1] - 0.2, 0.85).kasten(0.8, 1.95, 0.85, '#2a2a30', kx, 0, K[1] - 3, 0.8).kasten(0.03, 0.5, 0.04, '#dcdcdf', kx - 0.43, 1.1, K[1] - 2.72, 0.3); zu(kx, K[1] - 0.5, 0.9, 6);
  b.kasten(0.5, 0.52, 0.6, '#3a3a42', kx, 0.95, K[1] - 0.4, 0.9).kasten(0.16, 0.06, 0.34, '#0d0d10', kx - 0.3, 1.28, K[1] - 0.4, 0.6).kugel('#ffffff', kx - 0.26, 1.4, K[1] - 0.2, 0.02);
  for (let i = 0; i < 4; i++) deko(b, 'tasse', kx - 0.05, 0.95, K[1] + 0.5 + i * 0.26);
  deko(b, 'pflanze', K[0] + 1.5, 1.06, K[1]); deko(b, 'flasche', K[0] - 1.4, 1.06, K[1] - 0.1);
  const kaffee = [K[0] + 3, K[1] - 0.4];

  // ---- Tischtennis im Nordwesten, Server im Nordosten, Bänke mit Aussicht in der Mitte
  const P = [-13.1, -7.4];
  b.kasten(1.5, 0.05, 2.7, '#24303a', P[0], 0.72, P[1], 0.95).kasten(1.7, 0.15, 0.015, '#dcdcdf', P[0], 0.77, P[1], 0.6).strich(0.7, [P[0], 0.775, P[1] - 1.35], [P[0], 0.775, P[1] + 1.35]);
  for (const s of [-1, 1]) for (const q of [-1, 1]) b.kasten(0.06, 0.72, 0.06, STAHL, P[0] + s * 0.62, 0, P[1] + q * 1.15, 0.3);
  b.teil(new T.CylinderGeometry(0.09, 0.09, 0.02, 18), '#ff5a4d', lage(P[0] - 0.4, 0.78, P[1] + 0.9)).teil(new T.CylinderGeometry(0.09, 0.09, 0.02, 18), '#dcdcdf', lage(P[0] + 0.35, 0.78, P[1] - 0.95)).kugel('#ffffff', P[0] - 0.1, 0.8, P[1] + 0.5, 0.025);
  zu(P[0], P[1], 1.5, 2.7);
  for (let i = 0; i < 4; i++) {
    const x = 11.5 + i * 0.95, z = NORD + 0.65;
    b.kasten(0.82, 1.95, 0.8, '#131317', x, 0, z, 0.7);
    for (let j = 0; j < 9; j++) { b.kasten(0.7, 0.14, 0.02, '#232329', x, 0.12 + j * 0.2, z + 0.405, 0.25); for (let k = 0; k < 4; k++) leds.push([x - 0.24 + k * 0.09, 0.19 + j * 0.2, z + 0.43, 0.25 + ((i * 7 + j * 3 + k) % 5) * 0.16]); }
  }
  zu(12.92, NORD + 0.65, 3.8, 0.85);
  for (const s of [-1, 1]) { const x = s * 1.35, z = NORD + 1.7; b.kasten(1.9, 0.08, 0.5, HOLZ, x, 0.4, z, 0.8); for (const q of [-1, 1]) b.kasten(0.06, 0.4, 0.42, STAHL, x + q * 0.8, 0, z, 0.3); zu(x, z, 1.9, 0.5); for (const q of [-1, 1]) sitze.push({ x: x + q * 0.45, z, r: Math.PI, y: 0.01, vor: [x + q * 0.45, z + 0.7] }); }
  topf(0, NORD + 0.7, 1.1, 14); topf(-WEIT + 0.7, S - 0.7, 1.3, 23); topf(WEIT - 0.7, S - 0.7, 1.3, 31); topf(WEIT - 0.7, 5.6, 1.15, 12);
  // Leuchtende Laufwege im Boden
  for (let z = NORD + 3.4; z < S - 1; z += 0.28) if (z < -0.6 || z > 5) punkte.push([0, 0.006, z, 0.4]);
  for (let x = -14.4; x < 14.5; x += 0.28) punkte.push([x, 0.006, 6.1, 0.4]);

  // ---- Zusammensetzen
  const led = punktstoff(2.6);
  teile.push(b.netz(new T.MeshLambertMaterial({ vertexColors: true })), b.linien(linien), wolke(punkte, feinpunkte), wolke(leds, led));
  // Leuchtschrift über der Sofaecke
  const schrift = leinwand(1024, 200, (c, w, h) => { c.font = '780 132px Overpass, "Segoe UI", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = '#fff'; c.shadowBlur = 26; c.fillStyle = '#fff'; c.fillText('DÜSSELFAHRT', w / 2, h / 2 + 10); });
  const schild = new T.Mesh(new T.PlaneGeometry(6.4, 1.25), new T.MeshBasicMaterial({ map: schrift, transparent: true, depthWrite: false })); schild.position.set(-WEIT + 0.05, 1.75, L[1] - 0.4); schild.rotation.y = Math.PI / 2;
  // Anzeigetafel über der Kaffeebar
  const tafel = leinwand(1024, 320), brett = new T.Mesh(new T.PlaneGeometry(4.4, 1.375), new T.MeshBasicMaterial({ map: tafel })); brett.position.set(WEIT - 0.05, 1.85, K[1] + 0.4); brett.rotation.y = -Math.PI / 2;
  const spiel = leinwand(256, 256);
  const bild = new T.Mesh(new T.PlaneGeometry(0.62, 0.56), new T.MeshBasicMaterial({ map: spiel })); bild.position.set(ax + 0.406, 1.36, az); bild.rotation.y = Math.PI / 2;
  teile.push(schild, brett, bild);

  // ---- Die Stadt draußen
  const st = skyline(unten), stadt = st.b.netz(new T.MeshLambertMaterial({ vertexColors: true }), false), draussen = new T.Group();
  draussen.add(stadt, st.b.linien(linien), wolke(st.fenster, feinpunkte)); draussen.position.z = -4;
  const meer = [], welle = punktstoff(2, true);
  for (let i = 0; i < 74; i++) for (let j = 0; j < 128; j++) {
    const x = (j - 63.5) * 1.05 + (i % 2) * 0.5, z = -16 + i * 0.95, fern = Math.hypot(x / 64, (z - mitte) / 46);
    if (!(Math.abs(x) < WEIT + 0.6 && z > NORD - 0.6 && z < S + 0.6) && fern < 1) meer.push([x, unten - 0.75, z, 0.75 * (1 - fern) ** 1.2]);
  }
  draussen.add(wolke(meer.map(([x, y, z, a]) => [x, y, z + 4, a]), welle));
  return { teile, draussen, kaesten, sitze, kaffee, automat: [ax + 1.1, az], led, welle, tafel, spielbild: spiel, spitze: st.spitze, rand: [-WEIT, NORD + 0.12, WEIT, S], mitte, tiefe };
}

/** Hindernisse der Räume, bezogen auf deren Mitte: [x, z, Breite, Tiefe]. */
export const SPERRE = {
  agent: [[0, -2.02, 4.6, 0.1], [-2.28, 0, 0.06, 4.1], [2.28, 0, 0.06, 4.1], [0.05, -0.05, 3.2, 1.5], [-1.72, -1.72, 0.95, 0.42], [1.86, -1.45, 0.4, 0.4]],
  leitung: [[0, -2.12, 8, 0.1], [0.55, -0.1, 3.7, 1.7], [3.45, -1.35, 0.45, 0.45]],
  chef: [[-3.68, 0, 0.06, 4.8], [3.68, 0, 0.06, 4.8], [0.2, -0.1, 4, 1.85], [2.65, 0.65, 1.1, 1.1], [3.05, -1.15, 0.35, 0.35], [2.2, -1.75, 0.45, 0.45]],
  inhaber: [[-2.7, -1.98, 1.6, 0.5]], partner: [[-2.55, -1.92, 1.6, 0.5], [-3.15, 1.55, 0.45, 0.45]],
  neu: [],
};
