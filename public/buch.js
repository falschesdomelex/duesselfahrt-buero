// Das Bücherregal mit den Berichten: Punkte ordnen sich zu einem Regal, ein Buch dreht sich heraus, schlägt auf und lässt sich durchblättern.
import { el, monatsname } from './werkzeug.js';

const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches, warte = ms => new Promise(f => setTimeout(f, ruhig ? 0 : ms));
const datum = z => new Date(z).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
/** Aus den Berichten wird je Monat ein Buch, das neueste zuerst. */
export function binde(berichte) {
  const m = new Map();
  for (const b of berichte) { const d = new Date(b.zeit), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; if (!m.has(k)) m.set(k, { k, titel: monatsname(b.zeit), berichte: [] }); m.get(k).berichte.push(b); }
  return [...m.values()].sort((a, b) => b.k.localeCompare(a.k)).map(b => ({ ...b, berichte: b.berichte.sort((x, y) => x.zeit - y.zeit) }));
}

/** Feiner Staub, der sich zu einer Form ordnet und wieder zerstiebt. */
class Staub {
  constructor(c) { this.c = c; this.g = c.getContext('2d'); this.p = Array.from({ length: 1500 }, () => ({ x: Math.random(), y: Math.random(), zx: Math.random(), zy: Math.random(), a: Math.random() * 0.5 + 0.12 })); this.staerke = 0; this.lauf = this.lauf.bind(this); }
  form(rechtecke) {
    const k = this.c.getBoundingClientRect(), l = rechtecke.map(r => [(r.left - k.left) / k.width, (r.top - k.top) / k.height, r.width / k.width, r.height / k.height]), um = l.reduce((n, r) => n + r[2] + r[3], 0) || 1;
    this.p.forEach((p, i) => { let u = (i / this.p.length) * um, r = l[0]; for (const q of l) { if (u < q[2] + q[3]) { r = q; break; } u -= q[2] + q[3]; } if (!r) return; const s = i % 2; if (u < r[2]) { p.zx = r[0] + u; p.zy = r[1] + s * r[3]; } else { p.zx = r[0] + s * r[2]; p.zy = r[1] + (u - r[2]); } });
    this.zieht = 1;
  }
  frei() { for (const p of this.p) { const a = Math.random() * 6.3, r = 0.2 + Math.random() * 0.6; p.zx = 0.5 + Math.cos(a) * r; p.zy = 0.5 + Math.sin(a) * r; } this.zieht = 0.25; }
  start() { if (this.an) return; this.an = true; this.zuletzt = performance.now(); requestAnimationFrame(this.lauf); }
  ende() { this.an = false; }
  lauf(t) {
    if (!this.an) return; requestAnimationFrame(this.lauf);
    const dt = Math.min(0.05, (t - this.zuletzt) / 1000), { c, g } = this; this.zuletzt = t;
    const b = c.clientWidth, h = c.clientHeight; if (c.width !== b || c.height !== h) { c.width = b; c.height = h; }
    g.clearRect(0, 0, b, h); g.fillStyle = '#fff'; const zu = ruhig ? 1 : 1 - Math.exp(-dt * 5 * this.zieht);
    for (const [i, p] of this.p.entries()) { p.x += (p.zx - p.x) * zu + Math.sin(t * 0.0006 + i) * 0.00012; p.y += (p.zy - p.y) * zu + Math.cos(t * 0.0005 + i * 1.7) * 0.00016; g.globalAlpha = p.a; g.fillRect(p.x * b, p.y * h, 1.6, 1.6); }
    const x = b / 2 + Math.sin(t * 0.0004) * 30, y = h * 0.07, v = g.createRadialGradient(x, y, 0, x, y, 46); v.addColorStop(0, 'rgba(255,255,255,1)'); v.addColorStop(0.08, 'rgba(255,255,255,.8)'); v.addColorStop(0.3, 'rgba(255,255,255,.12)'); v.addColorStop(1, 'rgba(255,255,255,0)'); g.globalAlpha = 0.9; g.fillStyle = v; g.fillRect(x - 46, y - 46, 92, 92); g.globalAlpha = 1;
  }
}

export class Buecherregal {
  constructor(dialog, { lade, klang }) {
    Object.assign(this, { dialog, lade, klang }); this.feld = el('canvas', { class: 'staub', 'aria-hidden': 'true' }); this.buehne = el('div', { class: 'buehne' });
    dialog.append(this.feld, this.buehne, el('button', { class: 'knopf leise zu', type: 'button', onclick: () => this.zu() }, 'Schließen')); this.staub = new Staub(this.feld);
    dialog.addEventListener('close', () => this.staub.ende());
    dialog.addEventListener('cancel', e => { if (this.offen) { e.preventDefault(); this.regal(); } });
    dialog.addEventListener('keydown', e => { if (!this.offen) return; if (e.key === 'ArrowRight' || e.key === 'PageDown') this.blaettere(1); else if (e.key === 'ArrowLeft' || e.key === 'PageUp') this.blaettere(-1); else return; e.preventDefault(); });
  }
  zu() { this.offen = null; this.dialog.close(); }
  async auf() { this.berichte = await this.lade(); this.buecher = binde(this.berichte); this.dialog.showModal(); this.staub.start(); this.regal(); }
  regal() {
    this.offen = null; const n = this.berichte.length;
    const reihe = el('div', { class: 'reihe', role: 'list' }, this.buecher.map((b, i) => { const k = el('button', { class: `ruecken ${i ? '' : 'neu'}`, type: 'button', role: 'listitem', 'aria-label': `${b.titel}, ${b.berichte.length} ${b.berichte.length === 1 ? 'Bericht' : 'Berichte'}`, onclick: () => this.nimm(b, k) }, el('b', {}, b.titel), el('span', {}, String(b.berichte.length))); k.style.setProperty('--i', i); return k; }), el('i', { class: 'stuetze' }));
    this.buehne.replaceChildren(el('div', { class: 'regalwand' }, el('p', { class: 'frageklein' }, n ? 'Welchen Monat suchst du?' : 'Hier stehen später alle Berichte.'), el('div', { class: 'fach' }, reihe), el('p', { class: 'von' }, n ? `${n} ${n === 1 ? 'Bericht' : 'Berichte'} in ${this.buecher.length === 1 ? 'einem Buch' : `${this.buecher.length} Büchern`}` : 'Sobald ein Auftrag erledigt ist, kommt sein Bericht ins Regal.')));
    this.staub.frei(); requestAnimationFrame(() => this.staub.form([this.buehne.querySelector('.fach'), ...this.buehne.querySelectorAll('.ruecken')].map(x => x.getBoundingClientRect()))); this.buehne.querySelector('.ruecken')?.focus();
  }
  /** Das Buch kommt aus dem Regal, zeigt seinen Einband und schlägt auf. */
  async nimm(b, knopf) {
    if (this.nimmt) return; this.nimmt = true; this.klang('buch'); knopf.classList.add('zieht'); await warte(420);
    const einband = el('div', { class: 'einband' }, el('i', { class: 'ecke' }), el('i', { class: 'ecke' }), el('i', { class: 'ecke' }), el('i', { class: 'ecke' }), el('strong', {}, b.titel), el('span', {}, 'Berichte aus dem Büro'), el('div', { class: 'siegel', 'aria-hidden': 'true' }, el('i')));
    this.buehne.replaceChildren(el('div', { class: 'heraus' }, einband)); this.staub.form([]); this.staub.frei(); await warte(1150);
    this.klang('blatt'); einband.classList.add('auf'); await warte(480); this.nimmt = false; if (!this.dialog.open) return;
    this.offen = b; this.blatt = 0; this.seiten = null;
    this.links = el('article', { class: 'blatt links' }); this.rechts = el('article', { class: 'blatt rechts' });
    this.vor = el('button', { class: 'knopf', type: 'button', onclick: () => this.blaettere(1) }, 'Weiter'); this.zurueck = el('button', { class: 'knopf', type: 'button', onclick: () => this.blaettere(-1) }, 'Zurück'); this.stand = el('span', { class: 'von', 'aria-live': 'polite' });
    this.doppel = el('div', { class: 'doppelseite' }, this.links, el('i', { class: 'falz' }), this.rechts);
    this.buehne.replaceChildren(el('div', { class: 'aufgeschlagen' }, this.doppel, el('div', { class: 'blaettern' }, el('button', { class: 'knopf leise', type: 'button', onclick: () => this.regal() }, 'Ins Regal stellen'), this.zurueck, this.stand, this.vor)));
    this.umbruch(b); this.zeige(); this.staub.form([this.doppel.getBoundingClientRect()]); this.vor.focus();
  }
  /** Teilt die Berichte auf Seiten auf. Gemessen wird mit einer unsichtbaren Seite, damit nichts abgeschnitten wird. */
  umbruch(b) {
    const mass = this.rechts, passt = kinder => { mass.replaceChildren(...kinder); return mass.scrollHeight <= mass.clientHeight + 1; };
    const s = this.seiten = [], fertig = b.berichte.length;
    const anfang = [el('h2', {}, b.titel), el('p', { class: 'fett' }, 'Berichte aus dem Büro'), el('p', {}, fertig === 1 ? 'In diesem Monat gab es einen Bericht.' : `In diesem Monat gab es ${fertig} Berichte.`), el('dl', { class: 'zahlen' }, el('div', {}, el('dt', {}, 'Berichte'), el('dd', {}, String(fertig))), el('div', {}, el('dt', {}, 'Zuletzt'), el('dd', {}, datum(b.berichte.at(-1).zeit))))];
    s.push(anfang); const ziel = new Map(); let inhalt = [el('h3', {}, 'Inhalt')]; const inhalte = [], eintraege = [];
    for (const [i, x] of b.berichte.entries()) { const nr = el('span'), z = el('button', { class: 'zeile', type: 'button', onclick: () => this.zu_seite(ziel.get(x.id)) }, el('span', {}, String(i + 1)), el('b', {}, x.titel), nr); eintraege.push([x, nr]); if (!passt([...inhalt, z])) { inhalte.push(inhalt); inhalt = []; } inhalt.push(z); }
    inhalte.push(inhalt); s.push(...inhalte);
    for (const x of b.berichte) {
      if (s.length % 2) s.push([]); ziel.set(x.id, s.length);
      s.push([el('p', { class: 'kopfzeile' }, `Auftrag #${x.id}`), el('h2', { class: x.titel.length > 70 ? 'lang' : '' }, x.titel.length > 260 ? `${x.titel.slice(0, 257).trimEnd()}…` : x.titel), el('dl', { class: 'zahlen' }, el('div', {}, el('dt', {}, 'Wunsch von'), el('dd', {}, x.von)), el('div', {}, el('dt', {}, 'Bericht vom'), el('dd', {}, datum(x.zeit)))), x.dateien.length > 0 && el('p', { class: 'dateien' }, `Geändert: ${x.dateien.slice(0, 6).map(d => d.split('/').at(-1)).join(', ')}${x.dateien.length > 6 ? ` und ${x.dateien.length - 6} weitere` : ''}`)].filter(Boolean));
      let seite = [el('h3', {}, 'Bericht')];
      for (const abs of x.bericht.split(/\n+/).filter(t => t.trim())) {
        let worte = abs.trim().split(/\s+/);
        while (worte.length) {
          if (passt([...seite, el('p', {}, worte.join(' '))])) { seite.push(el('p', {}, worte.join(' '))); break; }
          let u = 0, o = worte.length; while (u < o - 1) { const m = (u + o) >> 1; if (passt([...seite, el('p', {}, worte.slice(0, m).join(' '))])) u = m; else o = m; }
          if (u) seite.push(el('p', {}, worte.slice(0, u).join(' '))); else if (seite.length < 2) { seite.push(el('p', {}, worte.shift())); } worte = worte.slice(u); s.push(seite); seite = [];
        }
      }
      if (seite.length) s.push(seite);
    }
    for (const [x, nr] of eintraege) nr.textContent = String(ziel.get(x.id) + 1);
    if (s.length % 2) s.push([]);
  }
  zeige() { const { seiten: s, blatt: b } = this, fuss = i => el('span', { class: 'seitenzahl' }, String(i + 1)); this.links.replaceChildren(...s[b], fuss(b)); this.rechts.replaceChildren(...(s[b + 1] ?? []), fuss(b + 1)); this.stand.textContent = `Seite ${b + 1} und ${b + 2} von ${s.length}`; this.zurueck.disabled = b < 1; this.vor.disabled = b + 2 >= s.length; }
  zu_seite(n) { this.blaettere(Math.sign(n - this.blatt) || 1, n - n % 2); }
  async blaettere(r, ziel = this.blatt + r * 2) {
    if (this.blaettert || !this.seiten || ziel < 0 || ziel >= this.seiten.length || ziel === this.blatt) return;
    this.blaettert = true; this.klang('blatt'); const alt = (r > 0 ? this.rechts : this.links).cloneNode(true); alt.classList.add('wendet', r > 0 ? 'vor' : 'rueck'); alt.setAttribute('aria-hidden', 'true');
    this.blatt = ziel; this.zeige(); this.doppel.append(alt); await warte(620); alt.remove(); this.blaettert = false;
  }
}
