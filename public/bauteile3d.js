// Bausteine für das 3D-Büro: Möbel, Figuren, Bildschirme und Lichter. Alles wird hier gerechnet, es gibt keine Modelldateien.
import * as T from './three.module.min.js';
import { grauton } from './figur.js';
import { schmuckbild, wuerfel } from './raum.js';

// ---------------------------------------------------------------- Helfer
const E = new T.Euler(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3();
/** Lage im Raum: Ort, Drehung, Größe. */
export const lage = (x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx } = {}) =>
  new T.Matrix4().compose(P.set(x, y, z).clone(), Q.setFromEuler(E.set(rx, ry, rz)).clone(), S.set(sx, sy, sz).clone());
const WUERFEL = new T.BoxGeometry(1, 1, 1), KUGEL = new T.SphereGeometry(1, 18, 13), KLEIN = new T.SphereGeometry(1, 10, 7);
const NORMAL = new T.Matrix3(), V = new T.Vector3(), F = new T.Color(), KANTEN = new WeakMap(), FLACH = new WeakMap();

/** Sammelt viele Teile zu einem Netz und einem Liniennetz. So braucht ein ganzer Raum nur zwei Zeichenbefehle. */
export class Bauer {
  constructor() { this.p = []; this.n = []; this.c = []; this.lp = []; this.lc = []; }
  teil(geo, farbe, m = lage(), linie = 0) {
    const g = geo.index ? (FLACH.get(geo) ?? (FLACH.set(geo, geo.toNonIndexed()), FLACH.get(geo))) : geo, p = g.attributes.position, n = g.attributes.normal;
    NORMAL.getNormalMatrix(m); F.set(farbe);
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(m); this.p.push(V.x, V.y, V.z);
      V.fromBufferAttribute(n, i).applyMatrix3(NORMAL).normalize(); this.n.push(V.x, V.y, V.z);
      this.c.push(F.r, F.g, F.b);
    }
    if (linie) this.kanten(geo, m, linie);
    return this;
  }
  kanten(geo, m, hell) {
    let p = KANTEN.get(geo); if (!p) KANTEN.set(geo, p = new T.EdgesGeometry(geo, 28).attributes.position);
    for (let i = 0; i < p.count; i++) { V.fromBufferAttribute(p, i).applyMatrix4(m); this.lp.push(V.x, V.y, V.z); this.lc.push(hell, hell, hell); }
  }
  /** Quader; y ist die Unterkante. */
  kasten(b, h, t, farbe, x, y, z, linie = 0.4, dreh = {}) { return this.teil(WUERFEL, farbe, lage(x, y + h / 2, z, { ...dreh, sx: b, sy: h, sz: t }), linie); }
  kugel(farbe, x, y, z, sx, sy = sx, sz = sx, dreh = {}, geo = KUGEL) { return this.teil(geo, farbe, lage(x, y, z, { ...dreh, sx, sy, sz })); }
  strich(hell, ...punkte) {
    for (let i = 1; i < punkte.length; i++) { this.lp.push(...punkte[i - 1], ...punkte[i]); this.lc.push(hell, hell, hell, hell, hell, hell); }
    return this;
  }
  netz(material, schatten = true) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    const m = new T.Mesh(g, material);
    m.castShadow = m.receiveShadow = schatten;
    return m;
  }
  linien(material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.lp, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.lc, 3));
    return new T.LineSegments(g, material);
  }
}

// ---------------------------------------------------------------- Punkte
/** Punktwolke mit fester Größe in Bildpunkten. a = Helligkeit je Punkt. */
export function punktstoff(groesse, welle = false) {
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { g: { value: groesse }, px: { value: 1 }, hell: { value: 1 }, zeit: { value: 0 } },
    vertexShader: `attribute float a; uniform float g, px, zeit; varying float v;
      void main() { vec3 q = position; v = a;
        ${welle ? 'q.y += sin(q.x * .31 + zeit * .7) * .42 + sin(q.z * .43 - zeit * .55 + q.x * .12) * .38; v *= .62 + .38 * sin(q.x * .31 + zeit * .7);' : ''}
        vec4 m = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * m; gl_PointSize = g * px${welle ? ' * clamp(46. / -m.z, .6, 1.8)' : ''}; }`,
    fragmentShader: `uniform float hell; varying float v; void main() { float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(vec3(1.), v * hell * smoothstep(.5, .28, d)); }`,
  });
}
export function wolke(liste, material) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(liste.flatMap(p => p.slice(0, 3)), 3));
  g.setAttribute('a', new T.Float32BufferAttribute(liste.map(p => p[3] ?? 0.6), 1));
  return new T.Points(g, material);
}

// ---------------------------------------------------------------- Bilder auf Flächen
export function leinwand(b, h, male) {
  const c = document.createElement('canvas');
  c.width = b; c.height = h;
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4;
  t.male = m => { const g = c.getContext('2d'); g.clearRect(0, 0, b, h); m(g, b, h); t.needsUpdate = true; };
  if (male) t.male(male);
  return t;
}
const strich = (g, breite, farbe, ...p) => { g.lineWidth = breite; g.strokeStyle = farbe; g.lineCap = g.lineJoin = 'round'; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
const schrift = (g, staerke, groesse, farbe) => { g.font = `${staerke} ${groesse}px Overpass, "Segoe UI", sans-serif`; g.fillStyle = farbe; };

let bilder;
/** Einmal je Seite gezeichnet und von allen Räumen benutzt. */
export function vorrat() {
  if (bilder) return bilder;
  const z = wuerfel(41);
  const code = leinwand(256, 512, (g, b, h) => {
    g.fillStyle = '#060608'; g.fillRect(0, 0, b, h);
    for (let y = 12; y < h; y += 16) { let x = 18 + Math.floor(z() * 4) * 16; for (let j = 0; j < 1 + z() * 3 && x < 226; j++) { const w = Math.min(14 + z() * 58, 240 - x); strich(g, 5, z() < 0.35 ? '#fff' : '#8a8a92', [x, y], [x + w, y]); x += w + 14; } }
  });
  code.wrapT = T.RepeatWrapping; code.repeat.set(1, 0.3125);
  const schirm = (grund, male) => leinwand(256, 160, (g, b, h) => { g.fillStyle = grund; g.fillRect(0, 0, b, h); male(g); });
  bilder = {
    code,
    aus: schirm('#060608', g => { g.fillStyle = '#8a8a92'; g.beginPath(); g.arc(128, 80, 5, 0, 7); g.fill(); }),
    fertig: schirm('#f4f4f5', g => { strich(g, 12, '#0b0b0d', [98, 66], [120, 88], [162, 40]); schrift(g, 740, 26, '#0b0b0d'); g.textAlign = 'center'; g.fillText('Fertig', 128, 134); }),
    fehler: schirm('#2a0d0b', g => { strich(g, 13, '#ff5a4d', [128, 32], [128, 68]); strich(g, 14, '#ff5a4d', [128, 91], [128, 91.1]); schrift(g, 740, 26, '#ff8b81'); g.textAlign = 'center'; g.fillText('Fehler', 128, 136); }),
    schein: leinwand(128, 128, g => { const v = g.createRadialGradient(64, 64, 0, 64, 64, 64); v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(0.18, 'rgba(255,255,255,.42)'); v.addColorStop(0.5, 'rgba(255,255,255,.1)'); v.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = v; g.fillRect(0, 0, 128, 128); }),
    haken: leinwand(96, 96, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(48, 48, 42, 0, 7); g.fill(); strich(g, 9, '#0b0b0d', [30, 49], [43, 62], [67, 35]); }),
    alarm: leinwand(96, 96, g => { g.fillStyle = '#ff5a4d'; g.beginPath(); g.arc(48, 48, 42, 0, 7); g.fill(); strich(g, 11, '#150302', [48, 25], [48, 51]); strich(g, 12, '#150302', [48, 69], [48, 69.1]); }),
    schlaf: leinwand(96, 96, g => { for (const [t, x, y, s] of [['z', 14, 84, 42], ['z', 42, 54, 32], ['z', 64, 30, 24]]) { schrift(g, 700, s, 'rgba(255,255,255,.85)'); g.fillText(t, x, y); } }),
    plus: leinwand(128, 128, g => { strich(g, 5, '#fff', [64, 24], [64, 104]); strich(g, 5, '#fff', [24, 64], [104, 64]); }),
  };
  return bilder;
}
/** Leuchtender Punkt oder Zeichen, immer zum Betrachter gedreht. */
export function leuchte(bild, groesse, { farbe = '#fff', addiert = true, tiefe = true } = {}) {
  const s = new T.Sprite(new T.SpriteMaterial({ map: bild, color: farbe, transparent: true, depthWrite: false, depthTest: tiefe, blending: addiert ? T.AdditiveBlending : T.NormalBlending }));
  s.scale.setScalar(groesse);
  return s;
}

// ---------------------------------------------------------------- Figuren
const misch = (a, b, t) => `#${new T.Color(a).lerp(new T.Color(b), t).getHexString()}`;
const schale = (weite, von = 0) => new T.SphereGeometry(1, 28, 16, 0, Math.PI * 2, von, weite);
const [KX, KY, KZ] = [0.27, 0.3, 0.26]; // halbe Maße des Kopfes

function haare(b, art, f, haut, hut) {
  const kappe = (dick, weite, neig, farbe = f) => b.teil(schale(weite), farbe, lage(0, 0.012, -0.008, { rx: -neig, sx: KX * dick, sy: KY * dick, sz: KZ * dick }));
  if (hut && ['afro', 'locken', 'stachel', 'dutt'].includes(art)) art = 'kurz';
  const kette = (punkte, r) => punkte.forEach(([x, y, z], i) => b.kugel(f, x, y, z, r * (1 - i * 0.07), r * 1.15, r * (1 - i * 0.07), {}, KLEIN));
  switch (art) {
    case 'glatze': return;
    case 'buzz': return kappe(1.065, 1.5, 0.5, misch(f, haut, 0.3));
    case 'scheitel': kappe(1.1, 1.5, 0.5); return b.kugel(f, 0.09, 0.235, 0.13, 0.19, 0.085, 0.13, { rz: -0.32 }).kugel(f, -0.17, 0.2, 0.09, 0.09, 0.07, 0.12, { rz: 0.5 });
    case 'stachel': kappe(1.07, 1.45, 0.5); for (let i = 0; i < 17; i++) { const w = i * 2.4, r = 0.045 * Math.sqrt(i) * 1.15; b.teil(new T.ConeGeometry(0.055, 0.17, 6), f, lage(Math.cos(w) * r * 1.1, 0.33 - r * r * 1.9, Math.sin(w) * r - 0.03, { rx: Math.sin(w) * r * 3, rz: -Math.cos(w) * r * 3 })); } return;
    case 'locken': kappe(1.06, 1.55, 0.5); for (let i = 0; i < 46; i++) { const t = Math.acos(1 - 1.02 * (i + 0.5) / 46), w = i * 2.4; V.set(Math.sin(t) * Math.cos(w) * KX * 1.13, Math.cos(t) * KY * 1.13, Math.sin(t) * Math.sin(w) * KZ * 1.13).applyAxisAngle(new T.Vector3(1, 0, 0), -0.52); b.kugel(f, V.x, V.y, V.z, 0.068, 0.068, 0.068, {}, KLEIN); } return;
    case 'afro': return b.teil(schale(1.92), f, lage(0, 0.06, -0.06, { rx: -0.72, sx: 0.42, sy: 0.4, sz: 0.38 })) && kappe(1.08, 1.5, 0.5);
    case 'bob': kappe(1.16, 2.02, 0.6); return b.kugel(f, 0, 0.19, 0.15, 0.23, 0.07, 0.115, { rx: 0.35 }).kugel(f, -0.27, -0.1, 0, 0.07, 0.17, 0.13).kugel(f, 0.27, -0.1, 0, 0.07, 0.17, 0.13);
    case 'lang': kappe(1.12, 1.62, 0.55); return b.kugel(f, 0, -0.18, -0.17, 0.26, 0.42, 0.11).kugel(f, -0.26, -0.2, -0.04, 0.065, 0.33, 0.1).kugel(f, 0.26, -0.2, -0.04, 0.065, 0.33, 0.1);
    case 'wellig': kappe(1.13, 1.6, 0.55); b.kugel(f, 0, -0.15, -0.16, 0.27, 0.36, 0.12); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.kugel(f, s * (0.27 + (i % 2) * 0.045), 0.1 - i * 0.1, -0.03 - (i % 2) * 0.03, 0.078, 0.078, 0.078, {}, KLEIN); return;
    case 'dutt': kappe(1.08, 1.5, 0.52); return b.kugel(f, 0, 0.375, -0.06, 0.115).teil(new T.TorusGeometry(0.075, 0.018, 6, 18), misch(f, '#000', 0.35), lage(0, 0.29, -0.05, { rx: 1.4 }));
    case 'zopf': kappe(1.08, 1.5, 0.52); return kette([[0.16, 0.2, -0.24], [0.27, 0.13, -0.23], [0.34, 0.02, -0.2], [0.37, -0.1, -0.17], [0.38, -0.22, -0.15], [0.37, -0.33, -0.14]], 0.085);
    case 'zoepfe': kappe(1.08, 1.5, 0.52); for (const s of [-1, 1]) kette([[s * 0.27, -0.06, 0], [s * 0.3, -0.16, 0.02], [s * 0.31, -0.26, 0.05], [s * 0.31, -0.36, 0.08], [s * 0.3, -0.45, 0.1]], 0.068); return;
    default: return kappe(1.09, 1.48, 0.5) && b.kugel(f, 0, 0.215, 0.13, 0.17, 0.055, 0.1, { rx: 0.3 });
  }
}

/** Eine Figur aus denselben Merkmalen wie in der Zeichnung. Bewegliche Teile bleiben eigene Netze. Wer läuft, hat Beine und hängende Arme. */
export function figur3d(a, stoff, laeuft = false) {
  const haut = grauton('haut', a.haut), haar = grauton('haarfarbe', a.haarfarbe), kleid = grauton('farbe', a.farbe), dunkel = misch(haut, '#000', 0.22);
  const hut = a.kopf === 'kappe' || a.kopf === 'muetze';
  // ---- Kopf
  const k = new Bauer();
  k.kugel(haut, 0, 0, 0, KX, KY, KZ).kugel(dunkel, -KX, 0, -0.01, 0.045, 0.065, 0.04).kugel(dunkel, KX, 0, -0.01, 0.045, 0.065, 0.04).kugel(dunkel, 0, -0.045, KZ, 0.026, 0.024, 0.024, {}, KLEIN);
  haare(k, a.frisur, haar, haut, hut);
  for (const s of [-1, 1]) k.teil(new T.TorusGeometry(0.07, 0.0095, 5, 12, 1.5), a.frisur === 'glatze' ? misch(haar, haut, 0.2) : misch(haar, '#000', 0.2), lage(s * 0.1, 0.034, 0.225, { rz: 0.82, rx: -0.14, ry: s * 0.5 }));
  if (a.bart === 'stoppeln' || a.bart === 'vollbart') {
    const voll = a.bart === 'vollbart';
    k.teil(schale(Math.PI - 2.12, 2.12), voll ? haar : misch(haar, haut, 0.62), lage(0, 0, 0, { rx: 0.12, sx: KX * (voll ? 1.07 : 1.032), sy: KY * (voll ? 1.12 : 1.032), sz: KZ * (voll ? 1.09 : 1.034) }));
  }
  if (a.bart === 'schnurrbart' || a.bart === 'vollbart') k.kugel(haar, -0.04, -0.092, 0.244, 0.052, 0.017, 0.02, { rz: 0.24 }, KLEIN).kugel(haar, 0.04, -0.092, 0.244, 0.052, 0.017, 0.02, { rz: -0.24 }, KLEIN);
  if (a.bart === 'kinnbart') k.kugel(haar, 0, -0.245, 0.17, 0.065, 0.065, 0.05);
  if (a.brille !== 'ohne') {
    const eckig = a.brille === 'eckig', sonne = a.brille === 'sonne', rand = '#0c0c0f';
    for (const s of [-1, 1]) {
      const m = lage(s * 0.1, 0.012, 0.262, { ry: s * 0.24, rz: eckig ? Math.PI / 4 : 0, sx: eckig ? 1.12 : 1 });
      k.teil(new T.TorusGeometry(0.076, 0.0115, 6, eckig ? 4 : 22), rand, m);
      if (sonne) k.teil(new T.CircleGeometry(0.076, 20), '#050506', m);
      k.kasten(0.012, 0.012, 0.26, rand, s * 0.232, 0.014, 0.12, 0, { ry: s * 0.18 });
    }
    k.kasten(0.05, 0.012, 0.012, rand, 0, 0.014, 0.284, 0);
  }
  if (a.kopf === 'kopfhoerer') { k.teil(new T.TorusGeometry(0.315, 0.021, 7, 26, Math.PI), '#5c5c62', lage(0, 0.02, -0.02, { sy: 1.1 })); for (const s of [-1, 1]) k.teil(new T.CylinderGeometry(0.088, 0.088, 0.07, 18), kleid, lage(s * 0.302, 0, -0.01, { rz: Math.PI / 2 })); }
  if (hut) {
    const tuch = misch(kleid, '#000', 0.25), kappe = a.kopf === 'kappe';
    k.teil(schale(kappe ? 1.36 : 1.42), tuch, lage(0, kappe ? 0.02 : 0.035, -0.01, { rx: -0.2, sx: KX * 1.17, sy: KY * (kappe ? 1.14 : 1.24), sz: KZ * 1.18 }));
    if (kappe) k.teil(new T.CylinderGeometry(0.235, 0.235, 0.018, 24, 1, false, -Math.PI / 2, Math.PI), misch(kleid, '#000', 0.45), lage(0, 0.15, 0.17, { rx: 0.2, sz: 1.3 })).kugel(kleid, 0, 0.365, -0.07, 0.022, 0.022, 0.022, {}, KLEIN);
    else k.teil(new T.TorusGeometry(0.297, 0.042, 8, 28), kleid, lage(0, 0.105, -0.035, { rx: Math.PI / 2 - 0.2, sy: 0.97 }));
  }
  const kopf = new T.Group();
  kopf.add(k.netz(stoff));
  const teil = tu => { const b = new Bauer(); tu(b); const n = b.netz(stoff, false); kopf.add(n); return n; };
  const auge = misch(grauton('augen', a.augen), '#000', 0.35);
  const augen = teil(b => { for (const s of [-1, 1]) b.kugel(auge, s * 0.1, 0, 0.236, 0.031, 0.039, 0.018, { ry: s * 0.36 }, KLEIN).kugel('#ffffff', s * 0.1 + 0.011, 0.013, 0.252, 0.0095, 0.0095, 0.006, {}, KLEIN); });
  augen.position.y = 0.012;
  const lid = misch(haut, '#000', 0.6), mundfarbe = misch(haut, '#000', 0.62);
  const zu = teil(b => { for (const s of [-1, 1]) b.teil(new T.TorusGeometry(0.036, 0.0075, 5, 10, Math.PI), lid, lage(s * 0.1, 0.018, 0.244, { rz: Math.PI, ry: s * 0.36 })); });
  const mund = {
    ruhig: teil(b => b.teil(new T.TorusGeometry(0.075, 0.0075, 5, 12, 1.1), mundfarbe, lage(0, -0.072, 0.232, { rz: Math.PI * 1.5 - 0.55, rx: 0.32 }))),
    froh: teil(b => b.teil(new T.CircleGeometry(0.062, 18, Math.PI, Math.PI), '#ffffff', lage(0, -0.112, 0.246, { rx: 0.36 })).teil(new T.TorusGeometry(0.062, 0.008, 5, 16, Math.PI), mundfarbe, lage(0, -0.112, 0.246, { rz: Math.PI, rx: -0.36 }))),
    sorge: teil(b => b.teil(new T.TorusGeometry(0.06, 0.008, 5, 12, 1.5), mundfarbe, lage(0, -0.185, 0.216, { rz: Math.PI / 2 - 0.75, rx: 0.36 }))),
  };
  // ---- Körper
  const r = new Bauer(), d = misch(kleid, '#000', 0.28), hell = misch(kleid, '#ffffff', 0.55);
  const rumpf = new T.LatheGeometry([[0.001, 0.42], [0.21, 0.43], [0.235, 0.5], [0.232, 0.62], [0.255, 0.76], [0.25, 0.85], [0.19, 0.925], [0.1, 0.96], [0.085, 1.0], [0.001, 1.0]].map(p => new T.Vector2(...p)), 24);
  r.teil(rumpf, kleid, lage(0, 0, 0, { sz: 0.74 })).teil(new T.CylinderGeometry(0.082, 0.095, 0.16, 16), dunkel, lage(0, 1.02, 0));
  if (a.kleidung === 'hoodie') r.teil(new T.TorusGeometry(0.155, 0.062, 9, 22), d, lage(0, 0.955, -0.035, { rx: Math.PI / 2 - 0.3, sy: 0.95 })).kasten(0.013, 0.13, 0.013, '#e9e9ec', -0.05, 0.77, 0.187, 0).kasten(0.013, 0.1, 0.013, '#e9e9ec', 0.05, 0.8, 0.183, 0);
  else if (a.kleidung === 'hemd') { for (const s of [-1, 1]) r.kasten(0.12, 0.045, 0.03, hell, s * 0.065, 0.925, 0.115, 0, { rz: s * 0.62, rx: -0.5 }); for (const y of [0.62, 0.72, 0.82]) r.kugel(hell, 0, y, 0.186, 0.012, 0.012, 0.008, {}, KLEIN); }
  else if (a.kleidung === 'sakko') { r.kugel('#f2f4f7', 0, 0.8, 0.125, 0.085, 0.17, 0.07).kasten(0.045, 0.24, 0.02, d, 0, 0.64, 0.19, 0); for (const s of [-1, 1]) r.kasten(0.075, 0.27, 0.022, d, s * 0.082, 0.65, 0.176, 0, { rz: s * -0.3, ry: s * 0.25 }); }
  else r.teil(new T.TorusGeometry(0.108, 0.03, 8, 22), d, lage(0, 0.952, 0, { rx: Math.PI / 2 }));
  const gruppe = new T.Group(), koerper = r.netz(stoff);
  kopf.position.set(0, 1.3, 0.015);
  const arm = s => {
    const b = new Bauer(), bahn = new T.CatmullRomCurve3((laeuft ? [[0, 0, 0], [s * 0.065, -0.13, -0.005], [s * 0.075, -0.25, 0.015], [s * 0.06, -0.35, 0.055]] : [[0, 0, 0], [s * 0.075, -0.13, 0.03], [s * 0.06, -0.19, 0.17], [s * -0.03, -0.085, 0.37]]).map(p => new T.Vector3(...p)));
    b.kugel(misch(kleid, '#000', 0.08), 0, 0, 0, 0.077).teil(new T.TubeGeometry(bahn, 14, 0.062, 10), misch(kleid, '#000', 0.08));
    if (laeuft) b.kugel(haut, s * 0.055, -0.395, 0.07, 0.05, 0.062, 0.05); else b.kugel(haut, s * -0.045, -0.078, 0.415, 0.052, 0.037, 0.062);
    const n = b.netz(stoff);
    n.position.set(s * 0.232, 0.845, 0.015);
    return n;
  };
  const links = arm(-1), rechts = arm(1);
  gruppe.add(koerper, kopf, links, rechts);
  // Oberschenkel hängt an der Hüfte, Unterschenkel mit Schuh am Knie
  const bein = s => {
    const o = new Bauer().teil(new T.CapsuleGeometry(0.088, 0.15, 5, 12), '#4b4b54', lage(0, -0.11, 0)), u = new Bauer().teil(new T.CapsuleGeometry(0.074, 0.13, 5, 12), '#45454d', lage(0, -0.09, 0)).kugel('#ececef', 0, -0.195, 0.035, 0.075, 0.05, 0.12);
    const oben = o.netz(stoff), knie = u.netz(stoff); knie.position.y = -0.22; oben.add(knie); oben.position.set(s * 0.105, 0.465, 0); oben.knie = knie; gruppe.add(oben); return oben;
  };
  const beine = laeuft ? [bein(-1), bein(1)] : null;
  if (beine) gruppe.traverse(o => { o.castShadow = false; });
  return { gruppe, kopf, augen, zu, mund, links, rechts, beine };
}

// ---------------------------------------------------------------- Möbel
const GRUND = '#1a1a1e', WAND = '#17171b', HOLZ = '#34343b', STAHL = '#26262b', HELL = '#dcdcdf';
export const FARBEN = { GRUND, WAND, HOLZ, STAHL, HELL };
export function pflanze(b, x, y, z, g = 1, saat = 1) {
  const w = wuerfel(saat);
  b.teil(new T.CylinderGeometry(0.2 * g, 0.14 * g, 0.32 * g, 14), '#2c2c32', lage(x, y + 0.16 * g, z), 0.55);
  for (let i = 0; i < 9; i++) {
    const r = i * 2.4 + w(), l = (0.52 + w() * 0.4) * g, n = 0.18 + (i % 3) * 0.26 + w() * 0.14;
    V.set(Math.sin(n) * Math.cos(r), Math.cos(n), Math.sin(n) * Math.sin(r)).multiplyScalar(l * 0.55);
    b.kugel(['#3f3f46', '#55555d', '#6d6d76'][i % 3], x + V.x, y + 0.3 * g + V.y, z + V.z, 0.075 * g, l * 0.55, 0.022 * g, { rx: Math.sin(r) * n, ry: 0, rz: -Math.cos(r) * n }, KLEIN);
  }
}
export function deko(b, art, x, y, z) {
  const topf = () => b.teil(new T.CylinderGeometry(0.075, 0.055, 0.1, 12), '#2c2c32', lage(x, y + 0.05, z));
  if (art === 'pflanze') { topf(); for (let i = 0; i < 6; i++) b.kugel('#77777f', x + Math.cos(i) * 0.045, y + 0.17, z + Math.sin(i) * 0.045, 0.024, 0.09, 0.012, { rz: -Math.cos(i) * 0.6, rx: Math.sin(i) * 0.6 }, KLEIN); }
  else if (art === 'ente') b.kugel(HELL, x, y + 0.06, z, 0.095, 0.062, 0.07).kugel(HELL, x - 0.055, y + 0.145, z, 0.05).kugel('#8a8a90', x - 0.11, y + 0.14, z, 0.028, 0.012, 0.02).kugel('#0b0b0d', x - 0.07, y + 0.16, z + 0.042, 0.009);
  else if (art === 'flasche') b.teil(new T.CylinderGeometry(0.05, 0.05, 0.24, 14), '#4a4a51', lage(x, y + 0.12, z)).teil(new T.CylinderGeometry(0.03, 0.03, 0.05, 12), HELL, lage(x, y + 0.265, z));
  else if (art === 'buecher') { b.kasten(0.3, 0.05, 0.2, '#3a3a41', x, y, z, 0.6, { ry: 0.1 }).kasten(0.27, 0.05, 0.19, '#8a8a90', x, y + 0.05, z, 0.6, { ry: -0.12 }).kasten(0.26, 0.05, 0.18, '#2c2c32', x, y + 0.1, z, 0.6, { ry: 0.2 }); }
  else if (art === 'kaktus') { topf(); b.kugel('#a8a8ad', x, y + 0.2, z, 0.042, 0.12, 0.042).kugel('#a8a8ad', x + 0.06, y + 0.2, z, 0.024, 0.055, 0.024).kugel('#a8a8ad', x - 0.06, y + 0.17, z, 0.024, 0.05, 0.024); }
  else b.teil(new T.CylinderGeometry(0.06, 0.052, 0.12, 16), '#ececef', lage(x, y + 0.06, z)).teil(new T.TorusGeometry(0.034, 0.011, 6, 14), '#ececef', lage(x + 0.066, y + 0.062, z));
}
/** Schreibtisch mit Blende nach vorn. */
export function tisch(b, x, z, breite, tiefe, hoch = 0.76) {
  b.kasten(breite, 0.055, tiefe, HOLZ, x, hoch - 0.055, z, 0.85).kasten(breite - 0.16, hoch - 0.2, 0.035, '#1c1c20', x, 0.14, z + tiefe / 2 - 0.09, 0.3);
  for (const s of [-1, 1]) b.kasten(0.05, hoch - 0.055, tiefe - 0.14, STAHL, x + s * (breite / 2 - 0.08), 0, z, 0.3);
}
export function stuhl(b, x, z, g = 1) {
  const form = new T.Shape(), w = 0.27 * g, h = 0.74 * g, r = 0.13 * g;
  form.moveTo(-w + r, 0).lineTo(w - r, 0).quadraticCurveTo(w, 0, w, r).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, r).quadraticCurveTo(-w, 0, -w + r, 0);
  b.teil(new T.ExtrudeGeometry(form, { depth: 0.07, bevelEnabled: false, curveSegments: 6 }), '#232328', lage(x, 0.5, z - 0.32, { rx: -0.08 }), 0.5)
    .kasten(0.52 * g, 0.08, 0.48, '#232328', x, 0.4, z, 0.35).kasten(0.06, 0.34, 0.06, STAHL, x, 0.06, z, 0).kasten(0.5, 0.04, 0.05, STAHL, x, 0.03, z, 0.3).kasten(0.05, 0.04, 0.5, STAHL, x, 0.03, z, 0.3);
}
export function tastatur(b, x, y, z) { b.kasten(0.46, 0.022, 0.17, '#111114', x, y, z, 0.6); for (let i = 0; i < 3; i++) b.strich(0.42, [x - 0.2, y + 0.026, z - 0.045 + i * 0.045], [x + 0.2, y + 0.026, z - 0.045 + i * 0.045]); b.kugel('#1c1c20', x + 0.34, y + 0.018, z, 0.038, 0.02, 0.055); }
/** Rahmen und Fuß des Bildschirms. Das Bild selbst liegt als eigene Fläche davor. */
export function monitor(b, x, y, z, breite, dreh) {
  const h = breite * 0.625, c = Math.cos(dreh), s = Math.sin(dreh);
  b.kasten(breite + 0.06, h + 0.06, 0.045, '#0d0d10', x, y + 0.2, z, 0.9, { ry: dreh }).kasten(0.07, 0.24, 0.04, STAHL, x - s * 0.04, y, z - c * 0.04, 0, { ry: dreh }).kasten(0.42, 0.018, 0.22, STAHL, x, y, z, 0.6, { ry: dreh });
  return { breite, h, x: x + s * 0.027, y: y + 0.23 + h / 2, z: z + c * 0.027, dreh };
}
/** Bücherwand entlang der z-Achse. blick ist die Seite, zu der die Bücher zeigen (1 = Osten, -1 = Westen). Das mittlere Fach bleibt für die Berichte frei. */
export function buecherwand(b, x, z, lang, blick, saat) {
  const w = wuerfel(saat), hoch = 2.4, tief = 0.42, faecher = [0.08, 0.62, 1.22, 1.84];
  b.kasten(0.04, hoch, lang, '#121216', x - blick * (tief / 2 - 0.02), 0, z, 0.3).kasten(tief + 0.04, 0.06, lang + 0.08, STAHL, x, hoch, z, 0.8);
  for (let i = 0; i <= 3; i++) b.kasten(tief, hoch, 0.05, STAHL, x, 0, z + (i / 3 - 0.5) * lang, 0.55);
  for (const y of faecher) b.kasten(tief, 0.04, lang, STAHL, x, y, z, 0.6);
  for (const [f, y] of faecher.entries()) if (f !== 2) for (let t = 0; t < 3; t++) {
    const von = z + (t / 3 - 0.5) * lang + 0.06, bis = z + ((t + 1) / 3 - 0.5) * lang - 0.06, luecke = w() < 0.4 ? bis - 0.45 : bis;
    for (let q = von; q < luecke - 0.08;) { const d = 0.045 + w() * 0.065, h = 0.3 + w() * 0.16; b.kasten(0.26, h, d, ['#2a2a30', '#45454d', '#6a6a73', '#a0a0a8'][Math.floor(w() * 4)], x + blick * 0.04, y + 0.04, q + d / 2, 0.35); q += d + 0.01; }
    if (luecke < bis) { const art = Math.floor(w() * 3), q = bis - 0.2; if (art === 0) b.teil(new T.LatheGeometry([[0.08, 0], [0.08, 0.03], [0.02, 0.06], [0.02, 0.14], [0.09, 0.2], [0.11, 0.32], [0.09, 0.32], [0.001, 0.2]].map(p => new T.Vector2(...p)), 18), '#e9e9ec', lage(x, y + 0.04, q)); else if (art === 1) deko(b, 'kaktus', x, y + 0.04, q); else b.kugel('#c9c9cf', x, y + 0.17, q, 0.12).kasten(0.12, 0.05, 0.12, STAHL, x, y + 0.04, q, 0.5); }
  }
  return { y: faecher[2] + 0.04, hoch: faecher[3] - faecher[2] - 0.06 };
}
/** Skateboard, Länge entlang z, Rollen unten. Die Unterseite ist für die Wand gemustert. */
export function skateboard(nr) {
  const b = new Bauer(), form = new T.Shape(), w = 0.115, l = 0.41;
  form.moveTo(-w, -l + 0.1).quadraticCurveTo(-w, -l, 0, -l).quadraticCurveTo(w, -l, w, -l + 0.1).lineTo(w, l - 0.1).quadraticCurveTo(w, l, 0, l).quadraticCurveTo(-w, l, -w, l - 0.1);
  const g = new T.ExtrudeGeometry(form, { depth: 0.018, bevelEnabled: false, curveSegments: 8 }), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const q = Math.max(0, Math.abs(p.getY(i)) - 0.27); p.setZ(i, p.getZ(i) - q * q * 3.2); }
  g.computeVertexNormals();
  b.teil(g, nr === 1 ? '#ececef' : '#3a3a42', lage(0, 0.115, 0, { rx: PIH }), 0.9);
  for (const z of [-0.25, 0.25]) { b.kasten(0.13, 0.03, 0.04, '#8a8a92', 0, 0.06, z, 0.3); for (const x of [-0.085, 0.085]) b.teil(new T.CylinderGeometry(0.032, 0.032, 0.035, 14), nr === 1 ? '#2a2a30' : '#f4f4f6', lage(x, 0.032, z, { rz: PIH })); }
  for (let i = -2; i <= 2; i++) b.strich(0.8, [-0.07, 0.092, i * 0.08 - 0.05], [0.07, 0.092, i * 0.08 + 0.05]);
  return b;
}
const PIH = Math.PI / 2;
/** Bild an der Wand, passend zur Rolle. */
export function wandbild(rolle, id, breite = 1.25) {
  const t = leinwand(276, 252), bild = new Image(276, 252);
  bild.onload = () => t.male(g => g.drawImage(bild, 0, 0, 276, 252));
  bild.src = schmuckbild(rolle, id);
  return new T.Mesh(new T.PlaneGeometry(breite, breite * 252 / 276), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
}
