// Düsseldorf bei Nacht, rund um das Büro: Häuser aus Linien, Fenster aus Punkten. Norden Medienhafen, Osten Hauptbahnhof, Süden Innenstadt, Westen Rhein.
import * as T from './three.module.min.js';
import { Bauer, lage, leinwand, punktstoff, wolke } from './bauteile3d.js';
import { wuerfel } from './raum.js';

/** Straßenniveau. Das Büro liegt weit oben. */
export const GRUND_Y = -11.5;
const G = GRUND_Y, STEIN = '#0e0e12', HELLER = '#17171c', V2 = p => new T.Vector2(...p);
const dach = new T.BufferGeometry(); // Satteldach, First läuft in x-Richtung
{
  const a = [-0.5, 0, 0.5], b = [0.5, 0, 0.5], c = [0.5, 0, -0.5], d = [-0.5, 0, -0.5], e = [-0.5, 1, 0], f = [0.5, 1, 0];
  dach.setAttribute('position', new T.Float32BufferAttribute([a, b, f, a, f, e, c, d, e, c, e, f, d, a, e, b, c, f].flat(), 3)); dach.computeVertexNormals();
}

/** Lichter, die eine Strecke entlangfahren. Gerechnet wird auf der Grafikkarte. */
function verkehrsstoff() {
  const m = punktstoff(2.6);
  m.vertexShader = `attribute float a; attribute vec3 bis; attribute vec2 lauf; uniform float g, px, zeit; varying float v;
    void main() { float t = fract(lauf.x + zeit * lauf.y); v = a * smoothstep(0., .04, t) * smoothstep(1., .96, t); vec4 m = modelViewMatrix * vec4(mix(position, bis, t), 1.); gl_Position = projectionMatrix * m; gl_PointSize = g * px; }`;
  return m;
}

/** S ist die Südwand, WEIT und NORD die übrigen Außenwände. */
export function baueStadt({ WEIT, NORD, S, feinpunkte }) {
  const w = wuerfel(17), gruppe = new T.Group(), mitte = (NORD + S) / 2, seiten = { n: new Bauer(), o: new Bauer(), s: new Bauer(), w: new Bauer() }, fenster = { n: [], o: [], s: [], w: [] }, bilder = [], fahrt = [];
  const netzstoff = new T.MeshLambertMaterial({ vertexColors: true, fog: false }), linienstoff = new T.LineBasicMaterial({ vertexColors: true, fog: false });
  const seite = (x, z) => { const a = x / (WEIT + 20), b = (z - mitte) / ((S - NORD) / 2 + 20); return Math.abs(a) > Math.abs(b) ? (a > 0 ? 'o' : 'w') : b > 0 ? 's' : 'n'; };
  const fern = (x, z) => Math.hypot(Math.max(0, Math.abs(x) - WEIT), Math.max(0, Math.abs(z - mitte) - (S - NORD) / 2));
  /** Fenster auf den Wänden, die zum Büro zeigen. */
  const beleuchte = (x, z, br, t, h, { anteil = 0.3, hell = 1, dx = 0.62, dy = 0.62, ab = 0.7, y0 = G } = {}) => {
    const l = fenster[seite(x, z)], k = hell * Math.max(0.28, 1 - fern(x, z) / 105);
    const reihe = (laenge, ort) => { const n = Math.floor((laenge - 0.5) / dx), m = Math.floor((h - ab - 0.3) / dy); for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) if (w() < anteil) l.push([...ort((i - n / 2) * dx, y0 + ab + j * dy), (0.35 + w() * 0.65) * k]); };
    if (Math.abs(x) - br / 2 > WEIT) reihe(t, (u, y) => [x - Math.sign(x) * (br / 2 + 0.04), y, z + u]);
    if (z - t / 2 > S) reihe(br, (u, y) => [x + u, y, z - t / 2 - 0.04]); else if (z + t / 2 < NORD) reihe(br, (u, y) => [x + u, y, z + t / 2 + 0.04]);
  };
  const haus = (x, z, br, t, h, linie, mitDach) => {
    const b = seiten[seite(x, z)]; b.kasten(br, h, t, STEIN, x, G, z, linie);
    if (mitDach) b.teil(dach, HELLER, lage(x, G + h, z, br > t ? { sx: br, sy: 1.1 + w(), sz: t } : { ry: Math.PI / 2, sx: t, sy: 1.1 + w(), sz: br }), linie);
    else if (h > 6 && w() < 0.5) b.kasten(br * 0.4, 0.7, t * 0.4, STEIN, x + (w() - 0.5) * br * 0.3, G + h, z, linie * 0.8);
    beleuchte(x, z, br, t, h);
  };

  // ---- Wahrzeichen. frei hält ihren Platz von gewöhnlichen Häusern frei.
  const N = NORD, frei = [[-2, N - 30, 62, 32], [WEIT + 27, 4, 24, 46], [0, S + 27, 60, 26]];

  // Rheinturm mit Lichtzeitpegel
  const turm = [8, N - 27];
  { const b = seiten.n, form = (p, hell) => b.teil(new T.LatheGeometry(p.map(V2), 18), '#1c1c21', lage(turm[0], G, turm[1]), hell);
    form([[1.5, 0], [0.86, 6], [0.66, 21]], 0.4); form([[0.66, 20.6], [2.7, 22.2], [3.3, 23], [3.3, 23.9], [2.4, 24.8], [1.3, 25.2], [1, 26.4], [0.3, 26.7], [0.24, 30.5], [0.06, 35]], 0.75);
    for (let i = 0; i < 62; i++) fenster.n.push([turm[0], G + 1.4 + i * 0.31, turm[1] + 1.56 - i * 0.0118, i % 6 ? 1 : 0.35]);
    for (const [r, y, n] of [[3.36, 23.45, 40], [2.95, 22.6, 30]]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; fenster.n.push([turm[0] + Math.cos(a) * r, G + y, turm[1] + Math.sin(a) * r, 1]); } }
  // Gehry-Bauten: schiefe, geschwungene Türme mit versetzten Fenstern
  for (const [x, z, h, r, saat] of [[-20, N - 22, 13, 2.5, 1], [-14.5, N - 24.5, 16, 2.7, 2], [-9, N - 22, 11.5, 2.3, 3], [-4.6, N - 25, 14, 2.2, 5]]) {
    const n = 26, m = 9, ort = (i, j) => { const a = i / n * Math.PI * 2, q = j / m, d = 1 + 0.2 * Math.sin(a * 3 + saat + q * 2.4) + 0.12 * Math.sin(a * 2 - q * 3 + saat * 2); return [x + Math.cos(a) * r * d + Math.sin(q * 2.6 + saat) * 0.85 * q, G + q * h * (1 + 0.05 * Math.sin(a + saat)), z + Math.sin(a) * r * d + Math.cos(q * 2 + saat) * 0.5 * q]; };
    const p = []; for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = ort(i, j), b = ort(i + 1, j), c = ort(i + 1, j + 1), d = ort(i, j + 1); p.push(a, d, c, a, c, b); }
    for (let i = 0; i < n; i++) p.push([x + Math.sin(2.6 + saat) * 0.85, G + h, z], ort(i + 1, m), ort(i, m));
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p.flat(), 3)); g.computeVertexNormals(); seiten.n.teil(g, '#24242a');
    for (let j = 0; j <= m; j += m) seiten.n.strich(0.7, ...Array.from({ length: n + 1 }, (_, i) => ort(i, j)));
    for (let i = 0; i < n; i += 2) seiten.n.strich(0.22, ...Array.from({ length: m + 1 }, (_, j) => ort(i, j)));
    for (let j = 1; j < m; j++) for (let i = 0; i < n; i++) { const o = ort(i + (j % 2) * 0.5, j + 0.2); if (o[2] > z && w() < 0.75) { o[2] += 0.1; fenster.n.push([...o, 0.55 + w() * 0.45]); } }
  }
  // Stadttor: zwei schräge Türme mit gemeinsamem Dach und offener Mitte
  { const x = 21, z = N - 27, h = 17, b = seiten.n;
    for (const s of [-1, 1]) { b.teil(new T.CylinderGeometry(2.1, 2.1, h, 3, 1), HELLER, lage(x + s * 3.4, G + h / 2, z, { ry: s > 0 ? -Math.PI / 2 : Math.PI / 2 }), 0.6); for (let j = 0; j < 21; j++) for (let i = 0; i < 5; i++) if (w() < 0.55) fenster.n.push([x + s * (2.7 + i * 0.5), G + 0.9 + j * 0.75, z + 1.9, 0.4 + w() * 0.5]); }
    b.kasten(11, 2, 3.4, HELLER, x, G + h, z, 0.75); for (const y of [4, 8, 12, 16]) b.strich(0.35, [x - 1.6, G + y, z + 1.6], [x + 1.6, G + y, z + 1.6]); }
  // Landtag: flache Ringe
  { const x = -29, z = N - 20; for (const [r, h] of [[5, 2.2], [3.4, 3.1], [1.8, 4.2]]) seiten.n.teil(new T.CylinderGeometry(r, r, h, 28), STEIN, lage(x, G + h / 2, z), 0.45); for (let i = 0; i < 46; i++) { const a = i / 46 * Math.PI * 2; fenster.n.push([x + Math.cos(a) * 5.05, G + 1.4, z + Math.sin(a) * 5.05, 0.8]); } }

  // Hauptbahnhof: langer Backsteinbau, hohe Eingangshalle, Uhrturm, dahinter die Gleishallen
  const bahn = [WEIT + 24, 4];
  { const b = seiten.o, [x, z] = bahn, l = fenster.o, vorn = x - 4;
    b.kasten(8, 5.4, 40, '#141418', x, G, z, 0.7).kasten(8.3, 0.35, 40.3, '#1d1d22', x, G + 5.4, z, 0.6);
    b.kasten(9.6, 9.2, 15, '#18181d', x - 0.6, G, z + 1, 0.85).kasten(10, 0.45, 15.4, '#22222a', x - 0.6, G + 9.2, z + 1, 0.8);
    for (let i = 0; i < 7; i++) { const q = z - 5 + i * 2; b.kasten(0.1, 5.4, 1.1, '#c9c9cf', x - 5.42, G + 3, q, 0.9); for (let j = 0; j < 14; j++) for (const s of [-0.3, 0, 0.3]) l.push([x - 5.5, G + 3.3 + j * 0.36, q + s, 0.9]); }
    b.kasten(2.4, 0.22, 15.4, '#2a2a31', x - 6.4, G + 2.5, z + 1, 0.9); for (let i = 0; i < 34; i++) l.push([x - 7.5, G + 2.42, z - 6.2 + i * 0.44, 1]);
    // Uhrturm
    const uz = z + 12.6; b.kasten(4.6, 17, 4.6, '#17171c', x - 0.6, G, uz, 0.9).kasten(5, 0.5, 5, '#22222a', x - 0.6, G + 17, uz, 0.85);
    for (let j = 0; j < 12; j++) for (const s of [-1.1, 0, 1.1]) if (w() < 0.6) l.push([x - 2.95, G + 1 + j * 0.95, uz + s, 0.7]);
    for (const s of [-1, 1]) for (let q = 0; q < 24; q++) for (let j = 0; j < 5; j++) { const o = z + s * (8.6 + 0 * j) + s * q * 0.46; if (Math.abs(o - uz) > 2.6 && Math.abs(o - z) < 19.6 && w() < 0.55) l.push([vorn - 0.05, G + 1 + j * 0.86, o, 0.4 + w() * 0.5]); }
    // Gleise mit Tonnendächern
    for (let i = 0; i < 4; i++) { const hx = x + 7.5 + i * 5; b.teil(new T.CylinderGeometry(2.5, 2.5, 38, 16, 1, true, -Math.PI / 2, Math.PI), '#101014', lage(hx, G + 3.6, z, { rx: Math.PI / 2, ry: 0 }), 0.35); for (let j = 0; j < 10; j++) b.strich(0.25, ...Array.from({ length: 9 }, (_, k) => { const a = k / 8 * Math.PI; return [hx + Math.cos(a) * 2.5, G + 3.6 + Math.sin(a) * 2.5, z - 19 + j * 4.2]; })); }
    for (let i = 0; i < 5; i++) b.strich(0.5, [x + 5 + i * 5, G + 0.25, z - 110], [x + 5 + i * 5, G + 0.25, z + 110]);
    // Schrift und Uhr
    const schrift = leinwand(1024, 128, (g, B, H) => { g.fillStyle = '#fff'; g.font = '760 92px Overpass, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#fff'; g.shadowBlur = 14; g.fillText('Düsseldorf Hauptbahnhof', B / 2, H / 2 + 8); });
    const m = new T.Mesh(new T.PlaneGeometry(13, 1.625), new T.MeshBasicMaterial({ map: schrift, transparent: true, depthWrite: false, fog: false })); m.position.set(x - 5.75, G + 10.7, z + 1); m.rotation.y = -Math.PI / 2; bilder.push(m);
    const uhr = leinwand(256, 256), u = new T.Mesh(new T.PlaneGeometry(3.4, 3.4), new T.MeshBasicMaterial({ map: uhr, transparent: true, fog: false })); u.position.set(x - 2.96, G + 14.6, uz); u.rotation.y = -Math.PI / 2; bilder.push(u);
    gruppe.uhr = d => uhr.male((g, B) => {
      g.translate(B / 2, B / 2); g.fillStyle = '#f4f4f6'; g.beginPath(); g.arc(0, 0, 118, 0, 7); g.fill(); g.strokeStyle = '#0b0b0d'; g.lineCap = 'butt';
      const zeiger = (a, von, bis, dick) => { g.lineWidth = dick; g.beginPath(); g.moveTo(Math.sin(a) * von, -Math.cos(a) * von); g.lineTo(Math.sin(a) * bis, -Math.cos(a) * bis); g.stroke(); };
      for (let i = 0; i < 12; i++) zeiger(i / 6 * Math.PI, 82, 106, i % 3 ? 8 : 14);
      zeiger((d.getHours() % 12 + d.getMinutes() / 60) / 6 * Math.PI, -18, 62, 17); zeiger(d.getMinutes() / 30 * Math.PI, -20, 96, 11); g.setTransform(1, 0, 0, 1, 0, 0);
    });
    // Züge: Lichterketten, die ein- und ausfahren
    for (let i = 0; i < 4; i++) { const hx = x + 7.5 + i * 5, ab = w(), v = (i % 2 ? 1 : -1) * (0.016 + i * 0.003); for (let j = 0; j < 40; j++) { const o = j * 0.5; fahrt.push([[hx, G + 1.1, z - 95 + o], [hx, G + 1.1, z + 95 + o], ab, v, 0.95]); } } }

  // Innenstadt im Süden
  { const b = seiten.s, l = fenster.s;
    // Dreischeibenhaus: drei versetzte, dünne Scheiben
    for (const [dx, dz, h] of [[-1.6, 1.7, 17], [0, 0, 19], [1.6, -1.7, 17]]) { const x = -13 + dx, z = S + 25 + dz; b.kasten(13, h, 1.35, '#15151a', x, G, z, 0.7); beleuchte(x, z, 13, 1.35, h, { anteil: 0.42, dx: 0.5, dy: 0.72 }); }
    // Kö-Bogen II: abgeschrägt und begrünt
    { const x = 6, z = S + 22; for (let i = 0; i < 6; i++) { b.kasten(13 - i * 0.6, 1.15, 7 - i * 1.05, '#131317', x, G + i * 1.15, z + i * 0.5, 0.55); for (let k = 0; k < 30; k++) l.push([x - 6 + k * 0.41 + i * 0.12, G + 0.35 + i * 1.15 + w() * 0.5, z + i * 0.5 - (7 - i * 1.05) / 2 - 0.06, 0.25 + w() * 0.5]); } }
    // Schauspielhaus: weiße geschwungene Wände
    { const x = -28, z = S + 24, n = 60, p = []; for (let i = 0; i < n; i++) { const q = i => { const a = i / n * Math.PI * 2; return [x + Math.cos(a) * (6 + Math.sin(a * 3) * 0.9), z + Math.sin(a) * (3.6 + Math.cos(a * 2) * 0.7)]; }, [ax, az] = q(i), [bx, bz] = q(i + 1); p.push([bx, G, bz], [ax, G, az], [ax, G + 4.6, az], [bx, G, bz], [ax, G + 4.6, az], [bx, G + 4.6, bz], [ax, G + 4.6, az], [x, G + 4.6, z], [bx, G + 4.6, bz]); if (!(i % 2)) b.strich(0.4, [ax, G, az], [ax, G + 4.6, az]); b.strich(0.8, [ax, G + 4.6, az], [bx, G + 4.6, bz]); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p.flat(), 3)); g.computeVertexNormals(); b.teil(g, '#3a3a42'); }
    // St. Lambertus mit dem verdrehten Turm und der Schlossturm
    { const x = 20, z = S + 24, n = 8, helm = []; b.kasten(3.4, 9, 3.4, '#17171c', x, G, z, 0.65).kasten(4.4, 5, 9, '#131317', x, G, z + 6, 0.45).teil(dach, HELLER, lage(x, G + 5, z + 6, { ry: Math.PI / 2, sx: 9, sy: 3.2, sz: 4.4 }), 0.5);
      for (let j = 0; j <= 10; j++) helm.push(Array.from({ length: n + 1 }, (_, i) => { const a = i / n * Math.PI * 2 + j * 0.13, r = 2.1 * (1 - j / 10.6); return [x + Math.cos(a) * r + Math.sin(j * 0.32) * 0.35, G + 9 + j * 1.05, z + Math.sin(a) * r]; }));
      const p = []; for (let j = 0; j < 10; j++) for (let i = 0; i < n; i++) p.push(helm[j][i], helm[j + 1][i], helm[j + 1][i + 1], helm[j][i], helm[j + 1][i + 1], helm[j][i + 1]);
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p.flat(), 3)); g.computeVertexNormals(); b.teil(g, '#202026'); for (let i = 0; i < n; i++) b.strich(0.55, ...helm.map(r => r[i]));
      for (let j = 0; j < 4; j++) for (const s of [-0.7, 0.7]) l.push([x + s, G + 2 + j * 1.8, z - 1.75, 0.8]);
      const sx = 28.5, sz = S + 21; b.teil(new T.CylinderGeometry(2.1, 2.2, 9, 20), '#18181d', lage(sx, G + 4.5, sz), 0.55).teil(new T.CylinderGeometry(1.7, 1.9, 1.6, 20), '#202026', lage(sx, G + 9.8, sz), 0.6).teil(new T.ConeGeometry(1.8, 1.6, 20), HELLER, lage(sx, G + 11.4, sz), 0.5);
      for (let j = 0; j < 5; j++) for (let i = 0; i < 9; i++) { const a = -Math.PI + (i + 0.5) / 9 * Math.PI; if (w() < 0.75) l.push([sx + Math.cos(a) * 2.2, G + 1.2 + j * 1.7, sz + Math.sin(a) * 2.2, 0.75]); } } }

  // Rhein im Westen mit der Rheinkniebrücke
  const ufer = -WEIT - 17, breit = 24, drueben = ufer - breit;
  { const b = seiten.w, z = -3, y = G + 3.2, x0 = ufer + 9, x1 = drueben - 9;
    b.kasten(x0 - x1, 0.45, 2.6, '#202026', (x0 + x1) / 2, y, z, 0.8); for (let i = 0; i < 6; i++) b.kasten(0.8, 3.2, 2, HELLER, x0 - 4 - i * 7, G, z, 0.4);
    const px = ufer - 7; for (const s of [-1, 1]) { b.kasten(0.55, 17, 0.55, '#2c2c33', px, G, z + s * 1.7, 0.9); for (let i = 1; i <= 4; i++) for (const q of [-1, 1]) b.strich(0.6, [px, y + i * 3.1, z + s * 1.7], [px + q * i * 3.9, y + 0.45, z + s * 1.3]); fenster.w.push([px, G + 17.3, z + s * 1.7, 1]); }
    for (let i = 0; i < 40; i++) for (const s of [-1, 1]) fenster.w.push([x0 - (x0 - x1) * i / 39, y + 0.7, z + s * 1.35, 0.6]);
    for (let i = 0; i < 26; i++) { const r = i % 2; fahrt.push([[x0, y + 0.75, z + (r ? 0.6 : -0.6)], [x1, y + 0.75, z + (r ? 0.6 : -0.6)], w(), (r ? 1 : -1) * (0.035 + w() * 0.012), 0.95]); }
    for (let q = -90; q < 100; q += 2.6) for (const x of [ufer + 0.5, drueben - 0.5]) fenster.w.push([x, G + 0.9, q, 0.5]); // Uferlaternen
    fahrt.push(...Array.from({ length: 14 }, (_, i) => [[ufer - 14, G + 0.5 + (i > 9 ? 0.6 : 0), -80 + i * 0.6], [ufer - 14, G + 0.5 + (i > 9 ? 0.6 : 0), 90 + i * 0.6], 0.45, 0.006, 0.9])); } // Frachtschiff

  // ---- Gewöhnliche Häuser in Blöcken. Weiter draußen niedriger und dunkler.
  for (let bx = -92; bx <= 92; bx += 9.4) for (let bz = mitte - 84; bz <= mitte + 84; bz += 9) {
    const d = fern(bx, bz); if (d < 15 || d > 62) continue;
    if (bx < ufer + 5 && bx > drueben - 5) continue;
    if (frei.some(([x, z, b, t]) => Math.abs(bx - x) < b / 2 + 4 && Math.abs(bz - z) < t / 2 + 4)) continue;
    if (bx > bahn[0] + 1 && bx < bahn[0] + 28 && Math.abs(bz - bahn[1]) < 200) continue; // Gleise
    const alt = w() < 0.55, linie = Math.max(0.1, 0.42 - d * 0.005), teile = 1 + Math.floor(w() * 2.4), breitseite = 7.4 / teile;
    for (let i = 0; i < teile; i++) haus(bx - 3.7 + breitseite * (i + 0.5), bz + (w() - 0.5) * 1.4, breitseite - 0.15, 4.6 + w() * 2, alt ? 6.5 + w() * 4 : 9 + w() ** 1.6 * (d < 24 ? 7 : 15), linie, alt);
  }
  // Straßen: Laternen und Autos
  for (const [x0, z0, x1, z1] of [[-WEIT - 11, -90, -WEIT - 11, 100], [WEIT + 11, -90, WEIT + 11, 100], [-90, N - 11, 90, N - 11], [-90, S + 11, 90, S + 11]]) {
    const lang = Math.hypot(x1 - x0, z1 - z0), l = Math.abs(x1 - x0) > 1 ? (z0 < 0 ? fenster.n : fenster.s) : x0 < 0 ? fenster.w : fenster.o, quer = Math.abs(x1 - x0) > 1;
    for (let q = 0; q < lang; q += 3) for (const s of [-1.9, 1.9]) l.push([x0 + (x1 - x0) * q / lang + (quer ? 0 : s), G + 1.1, z0 + (z1 - z0) * q / lang + (quer ? s : 0), 0.42]);
    for (let i = 0; i < 34; i++) { const s = i % 2 ? 0.7 : -0.7, v = (i % 2 ? 1 : -1) * (0.022 + w() * 0.014), ab = w(); for (const p of [-0.13, 0.13]) fahrt.push([[x0 + (quer ? 0 : s + p), G + 0.35, z0 + (quer ? s + p : 0)], [x1 + (quer ? 0 : s + p), G + 0.35, z1 + (quer ? s + p : 0)], ab, v, 0.9]); }
  }

  for (const k of Object.keys(seiten)) gruppe.add(seiten[k].netz(netzstoff, false), seiten[k].linien(linienstoff), wolke(fenster[k], feinpunkte));
  gruppe.add(...bilder);
  // Wasser und Platz aus Punkten
  const wasser = [], welle = punktstoff(2, true);
  for (let x = ufer - 0.6; x > drueben + 0.6; x -= 0.95) for (let z = -88; z < 98; z += 1.15) wasser.push([x + (Math.round(z) % 2) * 0.4, G + 0.1, z, 0.62 * Math.max(0.1, 1 - Math.abs(z - mitte) / 105)]);
  gruppe.add(wolke(wasser, welle));
  const auto = verkehrsstoff(), g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(fahrt.flatMap(f => f[0]), 3)); g.setAttribute('bis', new T.Float32BufferAttribute(fahrt.flatMap(f => f[1]), 3));
  g.setAttribute('lauf', new T.Float32BufferAttribute(fahrt.flatMap(f => [f[2], f[3]]), 2)); g.setAttribute('a', new T.Float32BufferAttribute(fahrt.map(f => f[4]), 1));
  const autos = new T.Points(g, auto); autos.frustumCulled = false; gruppe.add(autos);
  gruppe.uhr(new Date());
  return { gruppe, welle, auto, uhr: gruppe.uhr, spitze: [turm[0], G + 35.1, turm[1]] };
}
