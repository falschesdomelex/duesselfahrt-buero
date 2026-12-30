// Laufen im Büro: Wände und Möbel, der Weg zu einem angeklickten Ziel und die Bewegung der anderen. Reine Rechnung ohne Grafik.
export const RADIUS = 0.3;
const RASTER = 0.35;
export const winkel = (von, nach) => { const d = (nach - von) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };

/** rand und Kästen: [x0, z0, x1, z1]. Kästen sind Hindernisse. */
export class Grundriss {
  constructor(rand, kaesten) {
    const R = RADIUS;
    this.rand = [rand[0] + R, rand[1] + R, rand[2] - R, rand[3] - R];
    this.kaesten = kaesten.map(k => [k[0] - R, k[1] - R, k[2] + R, k[3] + R]);
    const [x0, z0, x1, z1] = this.rand;
    this.b = Math.floor((x1 - x0) / RASTER) + 1; this.t = Math.floor((z1 - z0) / RASTER) + 1;
    this.feld = new Uint8Array(this.b * this.t);
    for (let j = 0; j < this.t; j++) for (let i = 0; i < this.b; i++) this.feld[j * this.b + i] = this.frei(x0 + i * RASTER, z0 + j * RASTER) ? 1 : 0;
    this.nurErreichbar();
  }
  /** Behält nur die größte zusammenhängende Fläche, damit niemand in eine Ecke ohne Ausgang geschickt wird. */
  nurErreichbar() {
    const { b, t, feld } = this, teil = new Int32Array(b * t); let nr = 0, beste = 0, groesste = 0;
    for (let s = 0; s < b * t; s++) {
      if (!feld[s] || teil[s]) continue;
      const offen = [s]; teil[s] = ++nr; let n = 0;
      while (offen.length) { const k = offen.pop(), i = k % b; n++; for (const [m, ok] of [[k - 1, i > 0], [k + 1, i < b - 1], [k - b, k >= b], [k + b, k < b * (t - 1)]]) if (ok && feld[m] && !teil[m]) { teil[m] = nr; offen.push(m); } }
      if (n > groesste) { groesste = n; beste = nr; }
    }
    for (let s = 0; s < b * t; s++) if (teil[s] !== beste) feld[s] = 0;
  }
  /** Gehört dieser Ort zur begehbaren Fläche? */
  erreichbar(x, z) {
    if (!this.frei(x, z)) return false;
    const i = Math.floor((x - this.rand[0]) / RASTER), j = Math.floor((z - this.rand[1]) / RASTER);
    for (let q = Math.max(0, j - 1); q <= Math.min(this.t - 1, j + 2); q++) for (let p = Math.max(0, i - 1); p <= Math.min(this.b - 1, i + 2); p++) if (this.feld[q * this.b + p] && this.sicht(x, z, this.rand[0] + p * RASTER, this.rand[1] + q * RASTER)) return true;
    return false;
  }
  frei(x, z) {
    const [x0, z0, x1, z1] = this.rand;
    if (!(x >= x0 && x <= x1 && z >= z0 && z <= z1)) return false;
    for (const k of this.kaesten) if (x > k[0] && x < k[2] && z > k[1] && z < k[3]) return false;
    return true;
  }
  /** Ein Schritt. An Hindernissen gleitet man entlang, statt hängen zu bleiben. */
  schritt(x, z, dx, dz) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08)); dx /= n; dz /= n;
    for (let i = 0; i < n; i++) {
      if (this.frei(x + dx, z + dz)) { x += dx; z += dz; }
      else if (dx && this.frei(x + dx, z)) x += dx;
      else if (dz && this.frei(x, z + dz)) z += dz;
      else break;
    }
    return [x, z];
  }
  /** Der nächste Ort, an dem man stehen kann und zu dem ein Weg führt. */
  naechster(x, z) {
    if (this.erreichbar(x, z)) return [x, z];
    let best = null, weite = Infinity;
    for (let j = 0; j < this.t; j++) for (let i = 0; i < this.b; i++) {
      if (!this.feld[j * this.b + i]) continue;
      const px = this.rand[0] + i * RASTER, pz = this.rand[1] + j * RASTER, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < weite) { weite = d; best = [px, pz]; }
    }
    return best;
  }
  /** Ist die gerade Strecke frei? */
  sicht(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    for (const k of this.kaesten) {
      let t0 = 0, t1 = 1;
      for (const [a, d, u, o] of [[ax, dx, k[0], k[2]], [az, dz, k[1], k[3]]]) {
        if (Math.abs(d) < 1e-9) { if (a <= u || a >= o) t0 = 2; continue; }
        const p = (u - a) / d, q = (o - a) / d;
        t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q));
      }
      if (t0 < t1 - 1e-9) return false;
    }
    return true;
  }
  /** Kürzester Weg als Liste von Punkten, das Ziel eingeschlossen. Leer, wenn es keinen gibt. */
  weg(ax, az, bx, bz) {
    [ax, az] = this.naechster(ax, az); [bx, bz] = this.naechster(bx, bz);
    if (this.sicht(ax, az, bx, bz)) return [[bx, bz]];
    const { b, t, feld } = this, zelle = (x, z) => {
      let i = Math.round((x - this.rand[0]) / RASTER), j = Math.round((z - this.rand[1]) / RASTER), best = -1, weite = Infinity;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) {
        const p = i + u, q = j + v; if (p < 0 || q < 0 || p >= b || q >= t || !feld[q * b + p]) continue;
        const d = Math.hypot(this.rand[0] + p * RASTER - x, this.rand[1] + q * RASTER - z);
        if (d < weite) { weite = d; best = q * b + p; }
      }
      return best;
    };
    const start = zelle(ax, az), ziel = zelle(bx, bz);
    if (start < 0 || ziel < 0) return [];
    const kosten = new Float32Array(b * t).fill(Infinity), her = new Int32Array(b * t).fill(-1), fertig = new Uint8Array(b * t);
    const zi = ziel % b, zj = Math.floor(ziel / b), rest = k => { const x = Math.abs(k % b - zi), y = Math.abs(Math.floor(k / b) - zj); return Math.max(x, y) + 0.4142 * Math.min(x, y); };
    // Kleiner Haufen: immer die aussichtsreichste Zelle zuerst
    const haufen = [], vor = (p, q) => haufen[p][0] < haufen[q][0], tausche = (p, q) => { [haufen[p], haufen[q]] = [haufen[q], haufen[p]]; };
    const rein = e => { haufen.push(e); for (let k = haufen.length - 1; k && vor(k, (k - 1) >> 1); k = (k - 1) >> 1) tausche(k, (k - 1) >> 1); };
    const raus = () => {
      const e = haufen[0], l = haufen.pop();
      if (haufen.length) { haufen[0] = l; for (let k = 0; ;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < haufen.length && vor(c, m)) m = c; if (m === k) break; tausche(k, m); k = m; } }
      return e[1];
    };
    kosten[start] = 0; rein([rest(start), start]);
    while (haufen.length) {
      const k = raus();
      if (k === ziel) break;
      if (fertig[k]) continue;
      fertig[k] = 1;
      const i = k % b, j = Math.floor(k / b);
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        const p = i + u, q = j + v, n = q * b + p;
        if ((!u && !v) || p < 0 || q < 0 || p >= b || q >= t || !feld[n] || fertig[n]) continue;
        if (u && v && (!feld[j * b + p] || !feld[q * b + i])) continue; // nicht über Ecken
        const neu = kosten[k] + (u && v ? 1.4142 : 1);
        if (neu < kosten[n]) { kosten[n] = neu; her[n] = k; rein([neu + rest(n), n]); }
      }
    }
    if (her[ziel] < 0 && start !== ziel) return [];
    const roh = [[bx, bz]];
    for (let k = ziel; k >= 0; k = her[k]) roh.unshift([this.rand[0] + (k % b) * RASTER, this.rand[1] + Math.floor(k / b) * RASTER]);
    // Überflüssige Knicke weglassen
    const weg = []; let von = [ax, az];
    for (let k = 0; k < roh.length;) {
      let m = roh.length - 1; while (m > k && !this.sicht(...von, ...roh[m])) m--;
      weg.push(von = roh[m]); k = m + 1;
    }
    return weg;
  }
}

/** Die Bewegung eines anderen. Meldungen kommen ruckweise, gezeigt wird fließend mit kleiner Verspätung. */
export class Spur {
  constructor(verzug = 170) { this.verzug = verzug; this.p = []; }
  /** jetzt ist die eigene Uhr, t die des Servers. Stockt der Rechner, kommen viele Meldungen auf einmal; mit der Serverzeit behalten sie ihren Abstand. */
  neu({ x, z, r, y = 0, t: gesendet }, jetzt) {
    let t = jetzt;
    if (gesendet) { this.versatz = Math.min(jetzt - gesendet, (this.versatz ?? Infinity) + 2); t = gesendet + this.versatz; }
    const l = this.p.at(-1);
    if (l && Math.hypot(l.x - x, l.z - z) > 5) this.p = []; // Sprung
    else if (l && t - l.t > 260) this.p.push({ ...l, t: t - 120 }); // stand eine Weile still
    this.p.push({ x, z, r, y, t });
    if (this.p.length > 24) this.p.shift();
  }
  bei(t) {
    const p = this.p; t -= this.verzug;
    while (p.length > 2 && p[1].t <= t) p.shift();
    const a = p[0], b = p[1];
    if (!b || t <= a.t) return a;
    const k = Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, r: a.r + winkel(a.r, b.r) * k, y: a.y + (b.y - a.y) * k };
  }
  get ruht() { return this.p.length < 2; }
}
