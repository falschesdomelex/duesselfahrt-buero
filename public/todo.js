// Die To-do-Tafel der beiden Chefs. Sie ist rein intern: Weder das Team noch Claude bekommt davon etwas mit.
import { el } from './werkzeug.js';

const SPALTEN = [['geplant', 'Geplant'], ['arbeit', 'In Arbeit'], ['erledigt', 'Erledigt']];
export class TodoTafel {
  constructor(dialog, { anfrage, versuche, klang, ich }) {
    Object.assign(this, { dialog, anfrage, versuche, klang, ich }); this.liste = [];
    this.neu = el('input', { maxlength: 200, placeholder: 'Was steht an?', 'aria-label': 'Neuer Punkt', required: true });
    this.spalten = new Map(SPALTEN.map(([id, name]) => { const ul = el('ul', { 'aria-label': name, 'data-spalte': id }), zahl = el('span'); return [id, { ul, zahl, kasten: el('section', { class: 'spalte', 'data-spalte': id }, el('h3', {}, name, zahl), ul) }]; }));
    dialog.append(el('header', {}, el('div', {}, el('h2', {}, 'To-do'), el('p', { class: 'von' }, 'Nur für euch beide. Zieh die Karten dorthin, wo sie gerade stehen.')), el('button', { class: 'knopf leise', type: 'button', onclick: () => dialog.close() }, 'Schließen')),
      el('form', { class: 'neueskarte', onsubmit: e => { e.preventDefault(); const t = this.neu.value.trim(); if (!t) return; this.versuche(async () => { await this.anfrage('/api/todo', 'POST', { titel: t }); this.neu.value = ''; this.klang('karte'); this.neu.focus(); }); } }, this.neu, el('button', { class: 'knopf haupt', type: 'submit' }, 'Hinzufügen')),
      el('div', { class: 'spaltenreihe' }, [...this.spalten.values()].map(s => s.kasten)));
    this.ziehen();
  }
  auf() { this.zeige(this.liste); this.dialog.showModal(); this.neu.focus(); }
  zeige(liste) {
    this.liste = liste; if (this.zieht) return; // wer gerade zieht, bekommt den neuen Stand danach
    for (const [id, s] of this.spalten) { const l = liste.filter(t => t.spalte === id); s.zahl.textContent = String(l.length); const alt = new Map([...s.ul.children].map(k => [k.dataset.id, k])); s.ul.replaceChildren(...l.map(t => { const k = alt.get(String(t.id)); return k && k.stand === JSON.stringify(t) ? k : this.karte(t); })); }
  }
  karte(t) {
    const i = SPALTEN.findIndex(s => s[0] === t.spalte), schieb = r => this.versuche(() => this.aendere(t.id, { spalte: SPALTEN[i + r][0], vor: this.liste.find(x => x.spalte === SPALTEN[i + r][0])?.id ?? null }));
    const k = el('li', { class: 'zettel', tabindex: 0, 'data-id': t.id, 'aria-label': `${t.titel}, von ${t.von}. Pfeiltasten verschieben, Eingabe öffnet.` },
      el('p', {}, t.titel), t.notiz && el('p', { class: 'notiz' }, t.notiz), el('footer', {}, el('span', {}, `${t.von}, ${new Date(t.erstellt).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}`),
        el('span', { class: 'schieber' }, i > 0 && el('button', { type: 'button', 'aria-label': `Nach ${SPALTEN[i - 1][1]}`, onclick: () => schieb(-1) }, '←'), i < 2 && el('button', { type: 'button', 'aria-label': `Nach ${SPALTEN[i + 1][1]}`, onclick: () => schieb(1) }, '→'))));
    k.stand = JSON.stringify(t); k.oeffne = () => this.bearbeite(t, k);
    k.addEventListener('keydown', e => { if (e.target !== k) return; if (e.key === 'ArrowRight' && i < 2) schieb(1); else if (e.key === 'ArrowLeft' && i > 0) schieb(-1); else if (e.key === 'Enter') k.oeffne(); else return; e.preventDefault(); });
    return k;
  }
  aendere(id, d) { this.klang('karte'); return this.anfrage(`/api/todo/${id}`, 'PATCH', d); }
  bearbeite(t, k) {
    const titel = el('textarea', { rows: 2, maxlength: 200, 'aria-label': 'Titel' }, t.titel), notiz = el('textarea', { rows: 4, maxlength: 2000, placeholder: 'Notiz', 'aria-label': 'Notiz' }, t.notiz);
    const zurueck = () => { const n = this.karte(this.liste.find(x => x.id === t.id) ?? t); f.replaceWith(n); n.focus(); };
    const f = el('li', { class: 'zettel offen' }, el('form', { onsubmit: e => { e.preventDefault(); if (!titel.value.trim()) return titel.focus(); this.versuche(async () => { await this.aendere(t.id, { titel: titel.value, notiz: notiz.value }); if (f.isConnected) zurueck(); }); } }, titel, notiz, el('div', { class: 'aktionen' }, el('button', { class: 'knopf gefahr', type: 'button', onclick: () => this.versuche(() => this.anfrage(`/api/todo/${t.id}`, 'DELETE')) }, 'Löschen'), el('button', { class: 'knopf leise', type: 'button', onclick: zurueck }, 'Zurück'), el('button', { class: 'knopf haupt', type: 'submit' }, 'Speichern'))));
    f.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zurueck(); } }); k.replaceWith(f); titel.focus();
  }
  /** Ziehen mit Maus und Finger. Ein kurzer Klick öffnet die Karte. */
  ziehen() {
    let d = null; const ziel = (x, y) => { const s = [...this.spalten.values()].map(q => [q, q.kasten.getBoundingClientRect()]).find(([, r]) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)?.[0]; if (!s) return null; const vor = [...s.ul.children].find(k => k !== d.k && k !== d.platz && !k.classList.contains('offen') && y < k.getBoundingClientRect().top + k.offsetHeight / 2); return { ul: s.ul, vor }; };
    this.dialog.addEventListener('pointerdown', e => { const k = e.target.closest('.zettel'); if (!k || k.classList.contains('offen') || e.target.closest('button') || e.button) return; const r = k.getBoundingClientRect(); d = { k, id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, b: r.width, h: r.height, um: e.timeStamp }; });
    addEventListener('pointermove', e => {
      if (!d || e.pointerId !== d.id) return;
      if (!d.platz) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return; this.zieht = true; d.platz = el('li', { class: 'platzhalter' }); d.platz.style.height = `${d.h}px`; d.k.after(d.platz); d.k.classList.add('zieht'); d.k.style.width = `${d.b}px`; this.dialog.append(d.k); d.rahmen = this.dialog.getBoundingClientRect(); try { this.dialog.setPointerCapture(e.pointerId); } catch { /* egal */ } }
      d.k.style.transform = `translate(${e.clientX - d.dx - d.rahmen.left + this.dialog.scrollLeft}px, ${e.clientY - d.dy - d.rahmen.top + this.dialog.scrollTop}px) rotate(1.6deg)`;
      const z = ziel(e.clientX, e.clientY); if (z && (d.platz.parentNode !== z.ul || d.platz.nextElementSibling !== (z.vor ?? null))) z.ul.insertBefore(d.platz, z.vor ?? null);
    });
    const los = e => {
      if (!d || e.pointerId !== d.id) return; const x = d; d = null;
      if (!x.platz) { if (e.type === 'pointerup' && e.timeStamp - x.um < 500) x.k.oeffne(); return; }
      const spalte = x.platz.parentNode.dataset.spalte, vor = x.platz.nextElementSibling?.dataset.id, id = Number(x.k.dataset.id); x.k.classList.remove('zieht'); x.k.style.transform = x.k.style.width = ''; x.platz.replaceWith(x.k); this.zieht = false;
      if (e.type === 'pointerup') this.versuche(async () => { try { await this.aendere(id, { spalte, vor: vor ? Number(vor) : null }); } finally { this.zeige(this.liste); } }); else this.zeige(this.liste);
    };
    addEventListener('pointerup', los); addEventListener('pointercancel', los);
  }
}
