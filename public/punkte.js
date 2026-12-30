// Punktwolken, die ineinander übergehen, und das Licht, das durch sie führt. Alles rechnet die Grafikkarte.
const ruhig = matchMedia('(prefers-reduced-motion: reduce)');
const weich = t => t * t * (3 - 2 * t);
const klemme = t => Math.max(0, Math.min(1, t));

const PUNKT_VS = `
attribute vec3 a, b, m;
uniform float t, zeit, dpr, gr, streu, ma, mb, mass;
uniform vec2 halb, mitte;
varying float h;
vec3 form(vec3 p, float mo) {
  if (mo > 1.5) { float w = zeit * .05, c = cos(w), s = sin(w); p.xy = vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
  else if (mo > .5) p.y += sin(p.x * .008 + zeit * .5) * 26. + sin(p.z * .011 - zeit * .4 + p.x * .004) * 22.;
  return p;
}
void main() {
  float k = smoothstep(0., 1., clamp(t * 1.45 - m.z * .45, 0., 1.)), e = sin(k * 3.14159), s = m.z;
  vec3 p = mix(form(a, ma), form(b, mb), k);
  p.xy += e * streu * vec2(sin(s * 91. + p.y * .02), cos(s * 57. + p.x * .02));
  p.xy += .9 * vec2(sin(zeit * .7 + s * 40.), cos(zeit * .6 + s * 70.));
  float n = 900. / (900. + p.z);
  vec2 q = (p.xy * n * mass + mitte) / halb;
  gl_Position = vec4(q.x, -q.y, 0., 1.);
  gl_PointSize = gr * dpr * (.7 + .3 * n) * (.75 + .5 * fract(s * 7.));
  h = mix(m.x, m.y, k) * min(1., n * 1.15);
}`;
const PUNKT_FS = `precision mediump float; varying float h;
void main() { float d = length(gl_PointCoord - .5); float f = h * smoothstep(.5, .3, d); gl_FragColor = vec4(f); }`;
const LICHT_VS = `
attribute vec4 l; attribute float w; uniform float dpr; uniform vec2 halb; varying float h, warn;
void main() { gl_Position = vec4(l.x / halb.x, -l.y / halb.y, 0., 1.); gl_PointSize = l.z * dpr; h = l.w; warn = w; }`;
const LICHT_FS = `precision mediump float; varying float h, warn;
void main() { float d = length(gl_PointCoord - .5) * 2.; float f = h * (smoothstep(.16, .1, d) + .42 * pow(max(0., 1. - d), 3.2));
  gl_FragColor = vec4(vec3(f) * mix(vec3(1.), vec3(1., .3, .25), warn), f); }`;

function programm(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [art, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(art); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const { name } = gl.getActiveUniform(p, i); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}

/** Gleiche Welle wie im Shader, damit Lichter auf ihr liegen können. */
export const wellenhoehe = (x, z, zeit) => Math.sin(x * .008 + zeit * .5) * 26 + Math.sin(z * .011 - zeit * .4 + x * .004) * 22;
const formen = (p, i, mo, zeit) => {
  let x = p[i], y = p[i + 1]; const z = p[i + 2];
  if (mo === 2) { const w = zeit * .05, c = Math.cos(w), s = Math.sin(w); [x, y] = [x * c - y * s, x * s + y * c]; }
  else if (mo === 1) y += wellenhoehe(x, z, zeit);
  return [x, y, z];
};

export class Punkte {
  ok = false; pause = false; masz = 1; mitte = [0, 0]; lichter = []; proBild = null;
  #a; #b; #m; #ma = 0; #mb = 0; #beginn = 0; #dauer = 1; #t = 1; #laeuft = false; #sichtbar = true; #schweif = [];

  constructor(leinwand, { anzahl, groesse = 1.7, streu = 60 }) {
    Object.assign(this, { leinwand, anzahl, groesse, streu });
    const gl = this.gl = leinwand.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return;
    try { this.punkt = programm(gl, PUNKT_VS, PUNKT_FS); this.licht = programm(gl, LICHT_VS, LICHT_FS); } catch (e) { console.warn(e); return; }
    this.ok = true;
    this.#a = new Float32Array(anzahl * 3); this.#b = new Float32Array(anzahl * 3); this.#m = new Float32Array(anzahl * 3);
    for (let i = 0; i < anzahl; i++) this.#m[i * 3 + 2] = Math.random();
    this.puffer = { a: gl.createBuffer(), b: gl.createBuffer(), m: gl.createBuffer(), l: gl.createBuffer() };
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    leinwand.addEventListener('webglcontextlost', () => { this.ok = false; });
    new ResizeObserver(() => { this.#masse(); this.#an(); }).observe(leinwand);
    new IntersectionObserver(e => { this.#sichtbar = e.at(-1).isIntersecting; this.#an(); }).observe(leinwand);
    document.addEventListener('visibilitychange', () => this.#an());
    ruhig.addEventListener('change', () => this.#an());
    this.#masse();
  }

  #masse() {
    const { clientWidth: b, clientHeight: h } = this.leinwand, dpr = Math.min(2, devicePixelRatio || 1);
    this.breite = b; this.hoehe = h; this.dpr = dpr;
    this.leinwand.width = Math.round(b * dpr); this.leinwand.height = Math.round(h * dpr);
    this.beiGroesse?.();
  }

  /** Lässt die Wolke zur neuen Form fließen. Ein laufender Übergang wird an Ort und Stelle übernommen. */
  zu(form, { dauer = 1.6, reihe = false } = {}) {
    if (!this.ok) return;
    const n = this.anzahl, a = this.#a, b = this.#b, m = this.#m, zeit = performance.now() / 1000;
    if (this.#t < 1) {
      for (let i = 0; i < n * 3; i += 3) {
        const s = m[i + 2], k = weich(klemme(this.#t * 1.45 - s * .45)), e = Math.sin(k * Math.PI) * this.streu;
        const u = formen(a, i, this.#ma, zeit), v = formen(b, i, this.#mb, zeit);
        const x = u[0] + (v[0] - u[0]) * k, y = u[1] + (v[1] - u[1]) * k;
        a[i] = x + e * Math.sin(s * 91 + y * .02); a[i + 1] = y + e * Math.cos(s * 57 + (x + e * Math.sin(s * 91 + y * .02)) * .02); a[i + 2] = u[2] + (v[2] - u[2]) * k;
        m[i] += (m[i + 1] - m[i]) * k;
      }
      this.#ma = 0;
    } else { a.set(b); for (let i = 0; i < n * 3; i += 3) m[i] = m[i + 1]; this.#ma = this.#mb; }
    b.set(form.p); for (let i = 0; i < n; i++) { m[i * 3 + 1] = form.h[i]; if (reihe) m[i * 3 + 2] = i / n; }
    this.#mb = form.art ?? 0;
    this.#beginn = zeit; this.#dauer = ruhig.matches ? .001 : dauer; this.#t = 0;
    const gl = this.gl;
    for (const [k, d] of [['a', a], ['b', b], ['m', m]]) { gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer[k]); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); }
    this.#an();
  }

  /** Schickt das Führungslicht im Bogen an eine neue Stelle. */
  fuehre(x, y, dauer = 1.6) {
    const v = this.fuehrung ?? { x, y };
    this.weg = { x0: v.x, y0: v.y, x1: x, y1: y, beginn: performance.now() / 1000, dauer: ruhig.matches ? .001 : dauer, bogen: Math.min(150, Math.hypot(x - v.x, y - v.y) * .45) };
    this.fuehrung = v;
    this.#an();
  }

  /** Nach einer Pause geht es hier weiter. */
  weiter() { this.#an(); }
  #an() {
    if (!this.ok || this.pause || this.#laeuft || !this.#sichtbar || document.hidden) return;
    this.#laeuft = true;
    requestAnimationFrame(this.#bild);
  }

  #bild = jetzt => {
    this.#laeuft = false;
    if (!this.ok || this.pause || !this.#sichtbar || document.hidden) return;
    const gl = this.gl, zeit = jetzt / 1000, still = ruhig.matches, uhr = still ? 0 : zeit, halb = [this.breite / 2, this.hoehe / 2];
    this.#t = klemme((zeit - this.#beginn) / this.#dauer);
    gl.viewport(0, 0, this.leinwand.width, this.leinwand.height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);

    const { p, u } = this.punkt;
    gl.useProgram(p);
    for (const [name, wert] of Object.entries({ t: this.#t, zeit: uhr, dpr: this.dpr, gr: this.groesse, streu: this.streu, ma: this.#ma, mb: this.#mb, mass: this.masz })) gl.uniform1f(u[name], wert);
    gl.uniform2fv(u.halb, halb); gl.uniform2fv(u.mitte, this.mitte);
    this.#lege(p, [['a', 'a', 3, 12, 0], ['b', 'b', 3, 12, 0], ['m', 'm', 3, 12, 0]]);
    gl.drawArrays(gl.POINTS, 0, this.anzahl);

    this.proBild?.(uhr);
    const l = this.#lichtliste(zeit);
    if (l.length) {
      const q = this.licht;
      gl.useProgram(q.p); gl.uniform1f(q.u.dpr, this.dpr); gl.uniform2fv(q.u.halb, halb);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer.l); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(l), gl.DYNAMIC_DRAW);
      this.#lege(q.p, [['l', 'l', 4, 20, 0], ['w', 'l', 1, 20, 16]]);
      gl.drawArrays(gl.POINTS, 0, l.length / 5);
    }
    if (!still || this.#t < 1) this.#an();
  };

  #lege(p, felder) {
    const gl = this.gl;
    for (const [name, puffer, n, schritt, ab] of felder) {
      const o = gl.getAttribLocation(p, name);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.puffer[puffer]); gl.enableVertexAttribArray(o); gl.vertexAttribPointer(o, n, gl.FLOAT, false, schritt, ab);
    }
  }

  #lichtliste(zeit) {
    const l = [];
    for (const x of this.lichter) l.push(x.x, x.y, x.groesse, x.hell, x.warn ? 1 : 0);
    if (this.fuehrung) {
      const w = this.weg, f = this.fuehrung, k = weich(klemme((zeit - w.beginn) / w.dauer));
      f.x = w.x0 + (w.x1 - w.x0) * k; f.y = w.y0 + (w.y1 - w.y0) * k - Math.sin(k * Math.PI) * w.bogen;
      const s = this.#schweif; s.unshift([f.x, f.y]); s.length = Math.min(s.length, 22);
      const ort = (x, y) => [x * this.masz + this.mitte[0], y * this.masz + this.mitte[1]];
      s.forEach(([x, y], i) => { if (i && Math.hypot(x - f.x, y - f.y) > 2) l.push(...ort(x, y), 44 - i * 1.6, .5 * (1 - i / 22), 0); });
      l.push(...ort(f.x, f.y), 62 + (ruhig.matches ? 0 : Math.sin(zeit * 1.7) * 6), 1, 0);
    }
    return l;
  }
}

/** Kleine Wolke für das Porträt. Sie rechnet selbst: Eine weitere Fläche auf der Grafikkarte anzufordern, hielte die Seite an. */
export class Gesicht {
  #a; #b; #jetzt; #s; #beginn = 0; #dauer = 1; #laeuft = false; pause = true;
  constructor(leinwand, anzahl, streu) {
    Object.assign(this, { leinwand, anzahl, streu, g: leinwand.getContext('2d') });
    this.#a = new Float32Array(anzahl * 3); this.#b = new Float32Array(anzahl * 3); this.#jetzt = new Float32Array(anzahl * 3);
    this.#s = Float32Array.from({ length: anzahl }, Math.random);
  }
  /** Merkt sich die Form, ohne etwas zu zeigen. */
  setze(form, masz) { this.#lies(form, masz); this.#jetzt.set(this.#b); }
  zu(form, masz, dauer) { this.#a.set(this.#jetzt); this.#lies(form, masz); this.#beginn = performance.now(); this.#dauer = dauer * 1000; this.pause = false; this.#an(); }
  #lies({ p, h }, masz) { for (let i = 0; i < this.anzahl; i++) { this.#b[i * 3] = p[i * 3] * masz; this.#b[i * 3 + 1] = p[i * 3 + 1] * masz; this.#b[i * 3 + 2] = h[i]; } }
  #an() { if (this.#laeuft || this.pause) return; this.#laeuft = true; requestAnimationFrame(this.#bild); }
  #bild = zeit => {
    this.#laeuft = false;
    const l = this.leinwand, dpr = Math.min(2, devicePixelRatio || 1), b = Math.round(l.clientWidth * dpr), t = klemme((zeit - this.#beginn) / this.#dauer), uhr = zeit / 1000;
    if (this.pause || !b) return;
    if (l.width !== b) l.width = l.height = b;
    const bild = this.g.createImageData(b, b), d = bild.data, gross = Math.max(1, Math.round(1.1 * dpr)), a = this.#a, z = this.#b, j = this.#jetzt;
    for (let i = 0; i < this.anzahl; i++) {
      const s = this.#s[i], k = weich(klemme(t * 1.45 - s * .45)), e = Math.sin(k * Math.PI) * this.streu, q = i * 3;
      let x = a[q] + (z[q] - a[q]) * k, y = a[q + 1] + (z[q + 1] - a[q + 1]) * k;
      x += e * Math.sin(s * 91 + y * .02); y += e * Math.cos(s * 57 + x * .02);
      const h = j[q + 2] = a[q + 2] + (z[q + 2] - a[q + 2]) * k; j[q] = x; j[q + 1] = y;
      const px = Math.round((x + .9 * Math.sin(uhr * .7 + s * 40)) * dpr + b / 2), py = Math.round((y + .9 * Math.cos(uhr * .6 + s * 70)) * dpr + b / 2);
      for (let v = 0; v < gross; v++) for (let u = 0; u < gross; u++) {
        if (px + u < 0 || px + u >= b || py + v < 0 || py + v >= b) continue;
        const o = ((py + v) * b + px + u) * 4; d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] += h * 215;
      }
    }
    this.g.putImageData(bild, 0, 0);
    this.#an();
  };
}

// ---------------------------------------------------------------- Formen
const form = (n, art, je) => {
  const p = new Float32Array(n * 3), h = new Float32Array(n);
  for (let i = 0; i < n; i++) { const [x, y, z, hell] = je(i); p.set([x, y, z], i * 3); h[i] = hell; }
  return { p, h, art };
};
export const punkt = n => form(n, 0, () => [0, 0, 0, 0]);
export const scheibe = (n, r) => form(n, 2, i => { const w = i * 2.399963, d = r * Math.sqrt((i + .5) / n); return [Math.cos(w) * d, Math.sin(w) * d, 0, .5 + .4 * (1 - d / r)]; });
export const welle = (n, { links = -700, rechts = 700, reihen = 40, y = 150, tiefe = 1300, hell = .8 } = {}) => {
  const je = Math.ceil(n / reihen);
  return form(n, 1, i => { const t = Math.floor(i / je) / reihen; return [links + (rechts - links) * ((i % je) / je) * 1 + t * 5, y, -260 + tiefe * t, hell * (1 - t * .75)]; });
};
/** Alle Punkte fliegen nach außen und verlöschen. */
export const flug = (n, r) => form(n, 0, i => { const w = i * 2.399963, d = r * (.5 + Math.random()); return [Math.cos(w) * d, Math.sin(w) * d, -500 * Math.random(), 0]; });

/** Verteilt die Punkte auf eine Zeichnung: je heller eine Stelle, desto mehr Punkte. */
export function ausZeichnung(n, breite, hoehe, zeichne, { kanten = 0, flaeche = 1, hell = .85 } = {}) {
  const c = document.createElement('canvas'); c.width = breite; c.height = hoehe;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.strokeStyle = g.fillStyle = '#fff'; g.lineCap = g.lineJoin = 'round';
  zeichne(g);
  const d = g.getImageData(0, 0, breite, hoehe).data, l = new Float32Array(breite * hoehe), summe = new Float32Array(breite * hoehe);
  for (let i = 0; i < l.length; i++) l[i] = ((d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) / 255) * (d[i * 4 + 3] / 255);
  let s = 0;
  for (let i = 0; i < l.length; i++) {
    const kante = kanten && i > breite && i < l.length - breite ? Math.abs(l[i + 1] - l[i - 1]) + Math.abs(l[i + breite] - l[i - breite]) : 0;
    summe[i] = s += flaeche * l[i] ** 1.5 + kante * kanten;
  }
  // Reihenfolge mischen, damit benachbarte Punkte nicht als Block wandern.
  const platz = Uint32Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [platz[i], platz[j]] = [platz[j], platz[i]]; }
  let i = 0; const ziele = new Array(n);
  for (let k = 0; k < n; k++) {
    const w = ((k + Math.random()) / n) * s;
    while (i < summe.length - 1 && summe[i] < w) i++;
    ziele[platz[k]] = [(i % breite) + Math.random() - breite / 2, Math.floor(i / breite) + Math.random() - hoehe / 2, 0, hell * (.45 + .55 * Math.min(1, l[i] + kanten * .1))];
  }
  return form(n, 0, k => ziele[k]);
}
