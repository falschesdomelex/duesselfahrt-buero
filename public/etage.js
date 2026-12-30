// Die Etage: ein großer Raum mit zwei Eckbüros, Teamleiter in der Mitte, Kinoecke, Kaffeebar und den Plätzen der Agents.
import * as T from './three.module.min.js';
import { Bauer, FARBEN, buecherwand, deko, lage, leinwand, pflanze, punktstoff, wolke } from './bauteile3d.js';
import { GRUND_Y, baueStadt } from './stadt.js';

const { GRUND, WAND, STAHL, HOLZ } = FARBEN, PI = Math.PI;
export const NORD = -16, WEIT = 24, HOCH = 3.3, CHEF = [11.6, 8.8], LEITUNG = [8, 4.3], AGENT = [4.6, 4.1];
const SPALTEN = 4, ERSTE = 11.4, REIHE = 6.6;
export const ORT_CHEF = [[-WEIT + CHEF[0] / 2, NORD + CHEF[1] / 2], [WEIT - CHEF[0] / 2, NORD + CHEF[1] / 2]], ORT_LEITUNG = [0, -1];
export const platz = i => [(i % SPALTEN - (SPALTEN - 1) / 2) * 7, ERSTE + Math.floor(i / SPALTEN) * REIHE];
/** Südwand: hinter der letzten Reihe bleibt Platz zum Laufen. */
export const sued = anzahl => ERSTE + (Math.ceil(anzahl / SPALTEN) - 1) * REIHE + AGENT[1] / 2 + 4.2;
/** Bildfläche des Fernsehers: Mitte, Breite und Höhe. */
export const FERNSEHER = { x: -WEIT + 0.14, y: 1.72, z: 0, b: 4.9, h: 4.9 * 9 / 16 };

/** Baut alles, was fest steht. anzahl zählt den freien Platz mit. */
export function baueEtage(anzahl, linien, feinpunkte) {
  const S = sued(anzahl), tiefe = S - NORD, mitte = (S + NORD) / 2, b = new Bauer(), kaesten = [], sitze = [], punkte = [], leds = [], teile = [], waende = [], schalter = [];
  const zu = (x, z, bx, tz) => kaesten.push([x - bx / 2, z - tz / 2, x + bx / 2, z + tz / 2]);
  const bild = (breit, hoch, tx, x, y, z, ry, mehr = {}) => { const m = new T.Mesh(new T.PlaneGeometry(breit, hoch), new T.MeshBasicMaterial({ map: tx, ...mehr })); m.position.set(x, y, z); m.rotation.y = ry; teile.push(m); return m; };

  // ---- Boden, Turm darunter und Außenwände. Wände haben nur innen eine Fläche, von außen schaut die Kamera hindurch.
  b.kasten(WEIT * 2, -0.6 - GRUND_Y, tiefe, '#131316', 0, GRUND_Y, mitte, 0.5).kasten(WEIT * 2, 0.38, tiefe, '#18181c', 0, -0.4, mitte, 0.8);
  for (let x = -WEIT + 2; x < WEIT; x += 2) b.strich(0.085, [x, -0.012, NORD], [x, -0.012, S]);
  for (let z = NORD + 2; z < S; z += 2) b.strich(0.085, [-WEIT, -0.012, z], [WEIT, -0.012, z]);
  /** Ein Stück Außenwand. art: 'n', 'o', 's' oder 'w'; von und bis laufen entlang der Wand. */
  const aussen = (art, von, bis, fenster) => {
    const laengs = art === 'n' || art === 's', fest = { n: NORD, s: S, w: -WEIT, o: WEIT }[art], rein = art === 'n' || art === 'w' ? 1 : -1, w = bis - von, m = (von + bis) / 2;
    const ort = u => (laengs ? [u, fest + rein * 0.06] : [fest + rein * 0.06, u]), masz = (l, d) => (laengs ? [l, d] : [d, l]);
    const leiste = (u, l, y, h, d, f, hell) => { const [x, z] = ort(u), [bx, bz] = masz(l, d); b.kasten(bx, h, bz, f, x, y, z, hell); };
    if (fenster) {
      const n = Math.max(1, Math.round(w / 1.9));
      leiste(m, w, 0, 0.32, 0.12, WAND, 0.6); leiste(m, w, HOCH - 0.09, 0.09, 0.14, '#2b2b31', 0.8);
      for (let i = 0; i <= n; i++) leiste(von + 0.03 + (w - 0.06) / n * i, 0.06, 0.32, HOCH - 0.41, 0.09, '#2b2b31', 0.7);
    } else {
      const [x, z] = laengs ? [m, fest] : [fest, m];
      b.teil(new T.PlaneGeometry(w, HOCH), WAND, lage(x, HOCH / 2, z, { ry: { n: 0, s: PI, w: PI / 2, o: -PI / 2 }[art] }));
      const k = (u, y) => { const [p, q] = laengs ? [u, fest] : [fest, u]; return [p, y, q]; };
      b.strich(0.6, k(von, 0), k(von, HOCH), k(bis, HOCH), k(bis, 0), k(von, 0));
      for (let u = von + 2.4; u < bis - 1; u += 2.4) b.strich(0.12, k(u, 0), k(u, HOCH));
      leiste(m, w, 0, 0.1, 0.05, '#25252b', 0.5);
    }
  };
  const VORN = NORD + CHEF[1], FEST = 12.4;
  aussen('n', -WEIT, WEIT, true); aussen('w', NORD, VORN, true); aussen('o', NORD, VORN, true);
  aussen('w', VORN, FEST, false); aussen('o', VORN, 9.6, false); aussen('w', FEST, S, true); aussen('o', 9.6, S, true);
  aussen('s', -WEIT, -18.4, false); aussen('s', -18.4, 18.4, true); aussen('s', 18.4, WEIT, false);

  // ---- Möbel. seite: wohin man beim Sitzen schaut (0 = Süden, PI = Norden, PI/2 = Osten)
  const gedreht = (x, z, seite) => { const c = Math.round(Math.cos(seite)), s = Math.round(Math.sin(seite)); return { ort: (u, v) => [x + u * c + v * s, z - u * s + v * c], masz: (bu, tv) => (c ? [bu, tv] : [tv, bu]) }; };
  const sofa = (x, z, lang, seite) => {
    const d = gedreht(x, z, seite), k = (u, v, bu, tv, y, h, f, l = 0.55) => { const [px, pz] = d.ort(u, v), [bx, bz] = d.masz(bu, tv); b.kasten(bx, h, bz, f, px, y, pz, l); };
    k(0, 0, lang, 0.98, 0.08, 0.28, '#2b2b31'); k(0, -0.42, lang, 0.22, 0.36, 0.52, '#303037');
    for (const s of [-1, 1]) k(s * (lang / 2 + 0.1), 0, 0.2, 0.98, 0.06, 0.6, '#303037');
    const n = Math.round(lang / 1.05);
    for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * lang / n; k(u, 0.08, lang / n - 0.05, 0.76, 0.36, 0.09, '#3a3a42', 0.4); if (i % 2 === 0) k(u, -0.24, lang / n * 0.62, 0.16, 0.46, 0.34, ['#8a8a92', '#4b4b54', '#c9c9cf'][i % 3], 0.4); const [sx, sz] = d.ort(u, 0.1), [vx, vz] = d.ort(u, 1); sitze.push({ x: sx, z: sz, r: seite, y: -0.02, vor: [vx, vz] }); }
    zu(x, z, ...d.masz(lang + 0.4, 1));
  };
  const rund = (x, z, r, h = 0.4) => { b.teil(new T.CylinderGeometry(r, r, 0.05, 32), HOLZ, lage(x, h, z), 0.85).kasten(0.1, h - 0.02, 0.1, STAHL, x, 0, z, 0.3).teil(new T.CylinderGeometry(r * 0.55, r * 0.6, 0.03, 24), STAHL, lage(x, 0.015, z), 0.4); zu(x, z, r * 1.5, r * 1.5); };
  const topf = (x, z, gr, saat) => { pflanze(b, x, 0, z, gr, saat); zu(x, z, 0.4 * gr, 0.4 * gr); };
  const sessel = (x, z, seite) => { const d = gedreht(x, z, seite), k = (u, v, bu, tv, y, h, f) => { const [px, pz] = d.ort(u, v), [bx, bz] = d.masz(bu, tv); b.kasten(bx, h, bz, f, px, y, pz, 0.55); }; k(0, 0, 0.92, 0.86, 0.08, 0.34, '#2b2b31'); k(0, -0.36, 0.92, 0.2, 0.42, 0.5, '#303037'); for (const s of [-1, 1]) k(s * 0.44, 0.04, 0.14, 0.78, 0.42, 0.18, '#303037'); sitze.push({ x: d.ort(0, 0.1)[0], z: d.ort(0, 0.1)[1], r: seite, y: 0, vor: d.ort(0, 0.95) }); zu(x, z, ...d.masz(1, 0.9)); };
  const ring = (x, z, r0, n, dicht = 7) => { for (let i = 0; i < n; i++) { const r = r0 - i * 0.42, m = Math.round(r * dicht * PI); for (let k = 0; k < m; k++) { const a = k / m * PI * 2; punkte.push([x + Math.cos(a) * r, 0.01, z + Math.sin(a) * r, 0.5 - i * 0.06]); } } };

  // ---- Eckbüros. s = 1: der Inhaber links, s = -1: der Partner rechts, gespiegelt
  const regale = [];
  for (const [i, s] of [[0, 1], [1, -1]]) {
    const [cx, cz] = ORT_CHEF[i], [w, t] = CHEF, X = u => cx + u * s, innen = X(w / 2), vorn = cz + t / 2, tuer = [1.2, 3.3], h = 2.6;
    b.kasten(w, 0.03, t, GRUND, cx, -0.03, cz, 0.6);
    // Glasfront zum Raum mit offener Tür
    for (const [u0, u1] of [[-w / 2, tuer[0]], [tuer[1], w / 2]]) {
      const n = Math.max(1, Math.round((u1 - u0) / 1.7)); b.kasten(u1 - u0, 0.1, 0.08, '#25252b', X((u0 + u1) / 2), 0, vorn, 0.6);
      for (let k = 0; k <= n; k++) b.strich(0.55, [X(u0 + (u1 - u0) * k / n), 0, vorn], [X(u0 + (u1 - u0) * k / n), h, vorn]);
      b.strich(0.75, [X(u0), h, vorn], [X(u1), h, vorn]).strich(0.3, [X(u0), 1.1, vorn], [X(u1), 1.1, vorn]); zu(X((u0 + u1) / 2), vorn, u1 - u0, 0.1);
    }
    b.strich(0.95, [X(tuer[0]), 0, vorn], [X(tuer[0]), h, vorn], [X(tuer[1]), h, vorn], [X(tuer[1]), 0, vorn]);
    // Innenwand mit Bücherregal. Steht sie zwischen Kamera und Figur, wird sie durchsichtig.
    const r = new Bauer(), rx = innen - s * 0.3, rz = cz - 1.1, lang = 3.9;
    r.kasten(0.09, h, t, '#1a1a1f', innen, 0, cz, 0.7); const fach = buecherwand(r, rx, rz, lang, -s, 11 + i * 6);
    zu(innen, cz, 0.12, t); zu(rx, rz, 0.46, lang + 0.1);
    const stoff = new T.MeshLambertMaterial({ vertexColors: true, transparent: true }), kante = new T.LineBasicMaterial({ vertexColors: true, transparent: true }), wand = r.netz(stoff);
    const ruecken = leinwand(1536, 216), mitteFach = new T.Mesh(new T.PlaneGeometry(lang - 0.1, fach.hoch), new T.MeshBasicMaterial({ map: ruecken, transparent: true, depthWrite: false })); mitteFach.renderOrder = 1; mitteFach.position.set(rx - s * 0.16, fach.y + fach.hoch / 2, rz); mitteFach.rotation.y = -s * PI / 2;
    teile.push(wand, r.linien(kante), mitteFach); waende.push({ a: [innen, cz - t / 2], b: [innen, vorn], hoch: h, stoffe: [stoff, kante, mitteFach.material], o: 1 });
    regale.push({ ort: [rx - s * 1.05, rz], blick: s * PI / 2, bild: ruecken });
    // Bild und Schalter an der Innenwand, Sofa mit Aussicht in der Ecke
    schalter.push({ x: innen - s * 0.05, z: vorn - 0.7, y: 1.15, r: -s * PI / 2, vor: [innen - s * 0.6, vorn - 0.7] });
    sofa(X(-w / 2 + 1.0), cz + 1.9, 2.7, s * PI / 2); rund(X(-w / 2 + 2.9), cz + 1.9, 0.48); deko(b, 'tasse', X(-w / 2 + 2.8), 0.425, cz + 1.8); deko(b, 'buecher', X(-w / 2 + 3), 0.425, cz + 2.05);
    topf(X(-w / 2 + 0.75), cz - t / 2 + 0.8, 1.5, 31 + i); topf(X(-w / 2 + 0.7), vorn - 0.55, 1.15, 41 + i); topf(X(w / 2 - 0.65), cz + 1.75, 1.1, 51 + i);
    b.kasten(0.035, 1.6, 0.035, STAHL, X(3.1), 0, cz - 3.2, 0.5).teil(new T.CylinderGeometry(0.2, 0.2, 0.03, 20), STAHL, lage(X(3.1), 0.02, cz - 3.2)).teil(new T.CylinderGeometry(0.19, 0.29, 0.36, 24, 1, true), '#f4f4f6', lage(X(3.1), 1.72, cz - 3.2)).teil(new T.CylinderGeometry(0.185, 0.285, 0.35, 24), '#ffffff', lage(X(3.1), 1.72, cz - 3.2)); zu(X(3.1), cz - 3.2, 0.35, 0.35);
    ring(X(-0.4), cz - 0.7, 2.9, 4);
  }

  // ---- Kinoecke im Westen: dicker Fernseher, Sofas im U, Teppich
  const TV = FERNSEHER, L = [-19.4, 0];
  b.kasten(0.12, TV.h + 0.14, TV.b + 0.14, '#050507', -WEIT + 0.07, TV.y - TV.h / 2 - 0.07, 0, 1).kasten(0.5, 0.34, 4.2, '#202025', -WEIT + 0.3, 0, 0, 0.65).kasten(0.13, 0.09, 1.5, '#0d0d10', -WEIT + 0.42, 0.34, 0, 0.6); zu(-WEIT + 0.3, 0, 0.55, 4.3);
  for (const q of [-2.9, 2.9]) { b.kasten(0.36, 1.35, 0.32, '#121216', -WEIT + 0.35, 0, q, 0.7); for (const y of [0.35, 0.75, 1.1]) b.teil(new T.TorusGeometry(y > 1 ? 0.05 : 0.11, 0.012, 6, 22), '#c9c9cf', lage(-WEIT + 0.54, y, q, { ry: PI / 2 })); zu(-WEIT + 0.35, q, 0.4, 0.36); }
  sofa(-17, 0, 4.4, -PI / 2); sofa(L[0] - 0.5, -3.3, 2.9, 0); sofa(L[0] - 0.5, 3.3, 2.9, PI);
  rund(L[0] - 0.2, 0, 0.85); deko(b, 'tasse', L[0] - 0.5, 0.425, 0.2); deko(b, 'tasse', L[0], 0.425, -0.4); deko(b, 'buecher', L[0], 0.425, 0.3); ring(L[0] - 0.4, 0, 2.7, 5, 14);
  topf(-17, -3.4, 1.35, 5); topf(-17, 3.4, 1.2, 8);
  // Spielautomat und Leuchtschrift an der Westwand
  const ax = -WEIT + 0.5, az = 5.7;
  b.kasten(0.8, 1.75, 0.78, '#1d1d22', ax, 0, az, 0.8).kasten(0.42, 0.07, 0.74, '#2e2e35', ax + 0.5, 0.92, az, 0.7).kugel('#ff5a4d', ax + 0.55, 1.08, az - 0.18, 0.045).kasten(0.02, 0.1, 0.02, STAHL, ax + 0.55, 0.98, az - 0.18, 0);
  zu(ax + 0.1, az, 1.2, 0.9);

  // ---- Kaffeebar an der Ostseite
  const K = [18.4, 0];
  b.kasten(0.8, 1.0, 4.2, '#1f1f24', K[0], 0, K[1], 0.6).kasten(1, 0.06, 4.4, HOLZ, K[0], 1.0, K[1], 0.9); zu(K[0], K[1], 1, 4.4);
  for (let i = -1; i <= 1; i++) { const x = K[0] - 1.05, z = K[1] + i * 1.3; b.teil(new T.CylinderGeometry(0.22, 0.22, 0.07, 20), '#3a3a42', lage(x, 0.68, z), 0.7).kasten(0.06, 0.64, 0.06, STAHL, x, 0, z, 0.3).teil(new T.CylinderGeometry(0.2, 0.22, 0.03, 18), STAHL, lage(x, 0.015, z), 0.4); zu(x, z, 0.3, 0.3); sitze.push({ x, z, r: PI / 2, y: 0.24, vor: [x - 0.75, z] }); }
  const kx = WEIT - 0.45;
  b.kasten(0.8, 0.9, 5.2, '#1f1f24', kx, 0, K[1], 0.6).kasten(0.84, 0.05, 5.3, HOLZ, kx, 0.9, K[1], 0.85).kasten(0.8, 2.05, 0.95, '#2a2a30', kx, 0, K[1] - 3.2, 0.8).kasten(0.03, 0.5, 0.04, '#dcdcdf', kx - 0.43, 1.1, K[1] - 2.85, 0.3); zu(kx, K[1] - 0.5, 0.9, 6.4);
  // Kaffeemaschine mit zwei Ausläufen und Tassenwärmer
  const M = [kx, K[1] - 0.4];
  b.kasten(0.52, 0.56, 0.86, '#3a3a42', M[0] + 0.05, 0.95, M[1], 0.95).kasten(0.34, 0.12, 0.86, '#4b4b54', M[0] - 0.32, 1.39, M[1], 0.8).kasten(0.36, 0.03, 0.8, '#0d0d10', M[0] - 0.33, 0.96, M[1], 0.6);
  for (const q of [-0.2, 0.2]) b.teil(new T.CylinderGeometry(0.05, 0.06, 0.1, 14), '#c9c9cf', lage(M[0] - 0.33, 1.34, M[1] + q)).kasten(0.16, 0.025, 0.03, '#0d0d10', M[0] - 0.44, 1.33, M[1] + q, 0.5);
  for (let i = 0; i < 6; i++) deko(b, 'tasse', kx + 0.05 + (i % 2) * 0.17 - 0.08, 1.51, M[1] - 0.3 + Math.floor(i / 2) * 0.26);
  b.teil(new T.CylinderGeometry(0.11, 0.08, 0.26, 16), '#6a6a73', lage(kx, 1.24, K[1] + 0.55)).kasten(0.24, 0.16, 0.24, '#2a2a30', kx, 0.95, K[1] + 0.55, 0.6);
  deko(b, 'pflanze', K[0], 1.06, K[1] + 1.8); deko(b, 'flasche', K[0], 1.06, K[1] - 1.7); deko(b, 'flasche', kx, 0.95, K[1] + 1.3); deko(b, 'kaktus', kx, 0.95, K[1] + 2.1);
  const kaffee = [kx - 1.05, M[1]];

  // ---- Nordmitte: langer Besprechungstisch mit Aussicht, Server, Bänke
  const B = [0, -9.6];
  b.kasten(5.6, 0.07, 1.5, HOLZ, B[0], 0.7, B[1], 0.95); for (const s of [-1, 1]) b.kasten(0.09, 0.7, 1.1, STAHL, B[0] + s * 2.3, 0, B[1], 0.4);
  zu(B[0], B[1], 5.6, 1.5);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const x = B[0] + (i - 1.5) * 1.35, z = B[1] + s * 1.2; b.kasten(0.5, 0.07, 0.48, '#2b2b31', x, 0.42, z, 0.5).kasten(0.5, 0.5, 0.06, '#303037', x, 0.5, z + s * 0.24, 0.5).kasten(0.06, 0.4, 0.06, STAHL, x, 0.02, z, 0).kasten(0.42, 0.03, 0.05, STAHL, x, 0.02, z, 0.3); zu(x, z, 0.45, 0.45); sitze.push({ x, z: z - s * 0.02, r: s > 0 ? PI : 0, y: 0.02, vor: [x, z + s * 0.8] }); }
  deko(b, 'pflanze', B[0], 0.77, B[1]); deko(b, 'tasse', B[0] - 1.6, 0.77, B[1] + 0.35); deko(b, 'buecher', B[0] + 1.5, 0.77, B[1] - 0.2);
  for (let i = 0; i < 3; i++) {
    const x = 9.2 + i * 0.95, z = NORD + 0.75;
    b.kasten(0.82, 2.05, 0.8, '#131317', x, 0, z, 0.7);
    for (let j = 0; j < 9; j++) { b.kasten(0.7, 0.15, 0.02, '#232329', x, 0.12 + j * 0.21, z + 0.405, 0.25); for (let k = 0; k < 4; k++) leds.push([x - 0.24 + k * 0.09, 0.2 + j * 0.21, z + 0.43, 0.25 + ((i * 7 + j * 3 + k) % 5) * 0.16]); }
  }
  zu(10.15, NORD + 0.75, 2.9, 0.85);
  for (const s of [-1, 1]) { const x = s * 2.6, z = NORD + 1.9; b.kasten(2.4, 0.08, 0.55, HOLZ, x, 0.4, z, 0.8); for (const q of [-1, 1]) b.kasten(0.06, 0.4, 0.46, STAHL, x + q, 0, z, 0.3); zu(x, z, 2.4, 0.55); for (const q of [-1, 1]) sitze.push({ x: x + q * 0.55, z, r: PI, y: 0.01, vor: [x + q * 0.55, z + 0.75] }); }
  topf(0, NORD + 0.8, 1.2, 14); topf(-10.6, NORD + 0.9, 1.4, 15); topf(-7.4, -5.6, 1.2, 16); topf(7.4, -5.6, 1.2, 17);

  // ---- Seitenstreifen neben den Plätzen: Tischtennis und Leseecke
  const P = [-19.6, 11];
  b.kasten(1.5, 0.05, 2.7, '#24303a', P[0], 0.72, P[1], 0.95).kasten(1.7, 0.15, 0.015, '#dcdcdf', P[0], 0.77, P[1], 0.6).strich(0.7, [P[0], 0.775, P[1] - 1.35], [P[0], 0.775, P[1] + 1.35]);
  for (const s of [-1, 1]) for (const q of [-1, 1]) b.kasten(0.06, 0.72, 0.06, STAHL, P[0] + s * 0.62, 0, P[1] + q * 1.15, 0.3);
  b.teil(new T.CylinderGeometry(0.09, 0.09, 0.02, 18), '#ff5a4d', lage(P[0] - 0.4, 0.78, P[1] + 0.9)).teil(new T.CylinderGeometry(0.09, 0.09, 0.02, 18), '#dcdcdf', lage(P[0] + 0.35, 0.78, P[1] - 0.95)).kugel('#ffffff', P[0] - 0.1, 0.8, P[1] + 0.5, 0.025);
  zu(P[0], P[1], 1.5, 2.7);
  const R = [20.6, 12.6]; sessel(R[0], R[1] - 1.75, 0); sessel(R[0], R[1] + 1.75, PI); rund(R[0], R[1], 0.42, 0.45); deko(b, 'tasse', R[0], 0.475, R[1]); ring(R[0], R[1], 2.4, 3, 12);
  topf(WEIT - 0.8, S - 0.8, 1.4, 31); topf(-WEIT + 0.8, S - 0.8, 1.4, 23); topf(WEIT - 0.7, R[1] - 2.2, 1.1, 12); topf(-WEIT + 0.7, FEST + 1.2, 1.15, 18);

  // ---- Leben an den Wänden: Schalter, Steckdosen, Klimageräte, Feuerlöscher, Rohre, Uhr, Plakate, Skateboards
  schalter.push({ x: -WEIT + 0.02, z: VORN + 0.55, y: 1.15, r: PI / 2, vor: [-WEIT + 0.6, VORN + 0.55] }, { x: WEIT - 0.02, z: 4.3, y: 1.15, r: -PI / 2, vor: [WEIT - 0.6, 4.3] }, { x: 19, z: S - 0.02, y: 1.15, r: PI, vor: [19, S - 0.6] });
  for (const q of schalter) { const m = y => lage(q.x, y, q.z, { ry: q.r }); b.teil(new T.BoxGeometry(0.17, 0.17, 0.03), '#e9e9ec', m(q.y), 0.9).teil(new T.BoxGeometry(0.075, 0.12, 0.05), '#c9c9cf', m(q.y), 0.5); if (Math.abs(q.x) > WEIT - 1 || q.r === PI) for (const d of [0, 1]) { const u = 0.35 + d * 0.2; b.teil(new T.BoxGeometry(0.15, 0.15, 0.025), '#dcdcdf', lage(q.x + Math.cos(q.r) * u, 0.3, q.z - Math.sin(q.r) * u, { ry: q.r }), 0.8).teil(new T.CircleGeometry(0.05, 14), '#8a8a92', lage(q.x + Math.cos(q.r) * u + Math.sin(q.r) * 0.016, 0.3, q.z - Math.sin(q.r) * u + Math.cos(q.r) * 0.016, { ry: q.r })); } }
  const klima = [];
  for (const [x, z, r] of [[-WEIT, 8.2, PI / 2], [WEIT, -5.6, -PI / 2], [WEIT, 6.9, -PI / 2], [-20.8, S, PI]]) {
    const vx = Math.round(Math.sin(r)), vz = Math.round(Math.cos(r)), o = (u, v) => [x + vx * v + vz * u, z + vz * v - vx * u], [mx, mz] = o(0, 0.14), quer = vx ? [0.26, 1.35] : [1.35, 0.26];
    b.kasten(quer[0], 0.34, quer[1], '#d2d2d7', mx, 2.78, mz, 0.9); const [sx, sz] = o(0, 0.275); b.kasten(vx ? 0.02 : 1.2, 0.05, vx ? 1.2 : 0.02, '#25252b', sx, 2.8, sz, 0.4); const [lx, lz] = o(-0.6, 0.03); b.strich(0.5, [lx, 2.78, lz], [lx, 2.2, lz]);
    klima.push({ x: sx, z: sz, vx, vz });
  }
  const rohr = (x, y, z0, z1) => { b.teil(new T.CylinderGeometry(0.055, 0.055, z1 - z0, 10), '#303037', lage(x, y, (z0 + z1) / 2, { rx: PI / 2 })); for (let z = z0 + 0.6; z < z1; z += 2.4) b.kasten(0.12, 0.13, 0.05, STAHL, x, y - 0.065, z, 0.5); };
  rohr(-WEIT + 0.12, 3.18, VORN, FEST); rohr(WEIT - 0.12, 3.18, VORN, 9.6); rohr(WEIT - 0.12, 3.04, VORN, 9.6);
  const loescher = (x, z, s) => { b.teil(new T.CylinderGeometry(0.085, 0.085, 0.42, 16), '#ff5a4d', lage(x + s * 0.13, 0.75, z)).teil(new T.CylinderGeometry(0.03, 0.05, 0.08, 10), '#25252b', lage(x + s * 0.13, 1, z)).kasten(0.03, 0.5, 0.2, STAHL, x + s * 0.02, 0.5, z, 0.5); };
  loescher(-WEIT, 12, 1); loescher(WEIT, 5, -1);
  // Skateboards hängen an zwei Haken an der Ostwand
  const brettort = [7.6, 8.7].map((z, i) => ({ nr: i + 1, x: WEIT - 0.14, y: 1.35, z, vor: [WEIT - 0.75, z] }));
  for (const o of brettort) { for (const y of [-0.3, 0.3]) b.kasten(0.16, 0.035, 0.05, '#8a8a92', WEIT - 0.08, o.y + y - 0.12, o.z - 0.13, 0.5).kasten(0.16, 0.035, 0.05, '#8a8a92', WEIT - 0.08, o.y + y - 0.12, o.z + 0.13, 0.5); const q = 0.27; b.strich(0.4, [WEIT - 0.01, 0.75, o.z - q], [WEIT - 0.01, 1.95, o.z - q], [WEIT - 0.01, 1.95, o.z + q], [WEIT - 0.01, 0.75, o.z + q], [WEIT - 0.01, 0.75, o.z - q]); }
  // Leuchtende Laufwege im Boden
  for (let z = NORD + 3.2; z < S - 1; z += 0.3) if (z < B[1] - 2.4 || (z > B[1] + 2.4 && z < ORT_LEITUNG[1] - 3) || z > ORT_LEITUNG[1] + 3) punkte.push([0, 0.006, z, 0.4]);
  for (let x = -WEIT + 1.4; x < WEIT - 1; x += 0.3) punkte.push([x, 0.006, 7.4, 0.4]);
  for (const s of [-1, 1]) for (let z = VORN + 0.4; z < 7.3; z += 0.3) if (z < -4.4 || z > 4.6) punkte.push([s * 15.95, 0.006, z, 0.35]);

  // ---- Zusammensetzen
  const led = punktstoff(2.6);
  teile.push(b.netz(new T.MeshLambertMaterial({ vertexColors: true })), b.linien(linien), wolke(punkte, feinpunkte), wolke(leds, led));
  const neon = (t, b, h, gr) => leinwand(b, h, (c, w, q) => { c.font = `780 ${gr}px Overpass, "Segoe UI", sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = '#fff'; c.shadowBlur = 26; c.fillStyle = '#fff'; c.fillText(t, w / 2, q / 2 + 10); });
  bild(5.4, 1.05, neon('DÜSSELFAHRT', 1024, 200, 132), -WEIT + 0.05, 1.7, 9.6, PI / 2, { transparent: true, depthWrite: false });
  bild(1.8, 0.35, neon('Kaffeebar', 640, 124, 92), WEIT - 0.05, 2.5, 2.93, -PI / 2, { transparent: true, depthWrite: false });
  const plakat = (male, x, y, z, ry, b2 = 0.9, h2 = 1.25) => bild(b2, h2, leinwand(360, 500, (g, B2, H2) => { g.fillStyle = '#0c0c0f'; g.fillRect(0, 0, B2, H2); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 4; g.strokeRect(9, 9, B2 - 18, H2 - 18); g.fillStyle = '#fff'; g.textAlign = 'center'; male(g, B2, H2); }), x, y, z, ry);
  const punkt = (g, x, y, r, a = 1) => { g.globalAlpha = a; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.globalAlpha = 1; }, gross = (g, t, x, y, n) => { g.font = `780 ${n}px Overpass, "Segoe UI", sans-serif`; g.fillText(t, x, y); };
  plakat((g, w2) => { for (let i = 0; i < 520; i++) { const a = i * 2.4, r = Math.sqrt(i) * 5.4; punkt(g, w2 / 2 + Math.cos(a) * r, 200 + Math.sin(a) * r, 1.9, 1 - r / 150); } punkt(g, w2 / 2, 200, 9); gross(g, 'Gute Fahrt', w2 / 2, 420, 52); }, -WEIT + 0.03, 1.7, -5.3, PI / 2);
  plakat((g, w2) => { for (let r = 0; r < 9; r++) for (let i = 0; i < 40; i++) punkt(g, 40 + i * 7.2, 150 + r * 22 + Math.sin(i * 0.32 + r * 0.7) * 13, 2.3, 0.35 + r * 0.07); gross(g, 'Am Rhein', w2 / 2, 420, 56); }, 21.6, 1.75, S - 0.03, PI);
  plakat((g, w2) => { const k = (x, y, n) => punkt(g, x, y, n); for (let i = 0; i < 60; i++) k(w2 / 2 + Math.sin(i * 0.105) * (i < 45 ? 2 : 0), 60 + i * 4.6, i > 14 && i < 21 ? 13 : i < 14 ? 1.8 : 3.4); gross(g, 'Rheinturm', w2 / 2, 420, 54); }, -22.6, 1.75, S - 0.03, PI);
  // Anzeigetafel über der Kaffeebar, echte Uhr daneben
  const tafel = leinwand(1024, 320); bild(4.2, 1.31, tafel, WEIT - 0.05, 2.22, K[1] - 0.2, -PI / 2);
  const uhr = leinwand(256, 256); bild(0.85, 0.85, uhr, WEIT - 0.05, 2.35, 4.3, -PI / 2, { transparent: true });
  const spiel = leinwand(256, 256); bild(0.62, 0.56, spiel, ax + 0.406, 1.36, az, PI / 2);
  // Fernseher: Ruhebild. Läuft ein Video, wird die Fläche zum Fenster auf das Video dahinter.
  const schirm = leinwand(1024, 576), glotze = bild(TV.b, TV.h, schirm, TV.x, TV.y, 0, PI / 2);

  // ---- Die Stadt draußen
  const st = baueStadt({ WEIT, NORD, S, feinpunkte });
  return { teile, draussen: st.gruppe, stadt: st, kaesten, sitze, waende, regale, schalter, klima, brettort, kaffee, maschine: [M[0] - 0.33, 1, M[1]], automat: [ax + 1.1, az], fernseher: { ort: [-17.95, 0], schirm, flaeche: glotze }, led, welle: st.welle, tafel, uhr, spielbild: spiel, spitze: st.spitze, rand: [-WEIT, NORD + 0.12, WEIT, S], mitte, tiefe,
    ziele: { kaffee, fenster: [[-1.2, NORD + 3], [4.4, NORD + 2.6], [-5.2, NORD + 2.4]], tisch: [[P[0], P[1] - 1.9, 0], [P[0], P[1] + 1.9, PI]], kino: [[-18, -2.1], [-18.1, 2.1]] } };
}

/** Hindernisse der Räume, bezogen auf deren Mitte: [x, z, Breite, Tiefe]. */
export const SPERRE = {
  agent: [[0, -2.02, 4.6, 0.1], [-2.28, 0, 0.06, 4.1], [2.28, 0, 0.06, 4.1], [0.05, -0.05, 3.2, 1.5], [-1.72, -1.72, 0.95, 0.42], [1.86, -1.45, 0.4, 0.4]],
  leitung: [[0, -2.12, 8, 0.1], [0.55, -0.1, 3.7, 1.7], [3.45, -1.35, 0.45, 0.45]],
  chef: [[0.2, -0.68, 4, 1.15]],
};
