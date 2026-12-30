// Verbindet das 3D-Büro mit Fernseher, Regal, To-do-Tafel, Emotes, Ton und Sprache.
import { Buecherregal } from './buch.js';
import { EMOTES } from './haltung.js';
import { Sprache } from './sprache.js';
import { TodoTafel } from './todo.js';
import { Ton } from './ton.js';
import { el } from './werkzeug.js';

const $ = id => document.getElementById(id);
export class Extras {
  constructor({ anfrage, versuche, melde, ich, sende }) {
    Object.assign(this, { anfrage, versuche, melde, ich, sendeText: sende }); this.ton = new Ton(); this.sprache = new Sprache({ ton: this.ton, melde }); this.stand = { licht: true, klima: false, tv: null, jetzt: Date.now() };
    const klang = n => this.ton.spiele(n);
    this.todo = new TodoTafel($('todo'), { anfrage, versuche, klang, ich }); this.regal = new Buecherregal($('regal'), { lade: () => anfrage('/api/berichte'), klang });
    this.emoteMenue(); this.tonMenue(); this.tvDialog(); this.kinoleiste(); this.mikro();
    // Ein Klick daneben schließt offene Menüs.
    document.addEventListener('pointerdown', e => { for (const m of document.querySelectorAll('.menue:not([hidden])')) if (!m.contains(e.target) && !document.querySelector(`[aria-controls=${m.id}]`)?.contains(e.target)) this.menue(m.id, false); });
    for (const d of [$('todo'), $('tv')]) d.addEventListener('click', e => { if (e.target === d) d.close(); });
  }
  get raum() { return $('raum3d').querySelector('canvas'); }
  async verbinde(szene) {
    this.szene = szene; const { Fernseher } = await import('./fernseher.js');
    this.fernseher = new Fernseher($('kino'), { ton: this.ton, melde: this.melde, sende: d => this.versuche(() => this.anfrage('/api/fernseher', 'POST', d)) });
    this.fernseher.beiGross = an => { $('kinoleiste').hidden = !an; document.body.classList.toggle('kinomodus', an); if (!an) this.raum.focus({ preventScroll: true }); }; this.fernseher.beiTitel = t => { $('kinotitel').textContent = t; };
    szene.nachBild = () => this.fernseher.lege(szene); this.dinge(this.stand); this.buecher();
  }
  dinge(d) { this.stand = d; this.sprache.fernsehen = !!d.tv?.laeuft; this.szene?.dinge(d); this.fernseher?.zeige(d.tv, d.jetzt - Date.now()); this.tvStand(); }
  todos(l) { this.todo.zeige(l); }
  buecher() { clearTimeout(this.buchUhr); this.buchUhr = setTimeout(async () => { try { const { binde } = await import('./buch.js'); this.szene?.buecher(binde(await this.anfrage('/api/berichte')).map(b => b.titel)); } catch { /* beim nächsten Mal */ } }, 600); }
  /** Was die Szene auslöst. */
  aktion(name, wert) {
    if (name === 'todo') this.todo.auf(); else if (name === 'regal') this.versuche(() => this.regal.auf());
    else if (name === 'licht' || name === 'klima') this.versuche(() => this.anfrage('/api/dinge', 'POST', { [name]: wert }));
    else if (name === 'tv') { this.tvStand(); $('tv').showModal(); $('tvlink').focus(); $('tvlink').select(); } else if (name === 'kino') this.fernseher?.grossbild(true);
    else if (name === 'emotes') this.menue('emotes'); else if (name === 'reden') this.rede(wert); else if (name === 'hinweis') this.melde(wert);
  }
  menue(id, an = $(id).hidden) { for (const m of document.querySelectorAll('.menue')) { const auf = m.id === id && an; m.hidden = !auf; document.querySelector(`[aria-controls=${m.id}]`)?.setAttribute('aria-expanded', String(auf)); } if (an) $(id).querySelector('button')?.focus(); }
  emoteMenue() {
    $('emotes').append(...EMOTES.map(e => el('button', { type: 'button', onclick: () => { this.menue('emotes', false); this.szene?.geste(e.h); this.raum.focus({ preventScroll: true }); } }, e.name, e.taste && el('kbd', {}, e.taste))));
    $('w-emotes').addEventListener('click', () => this.menue('emotes')); $('w-springen').addEventListener('click', () => { this.szene?.springe(); this.raum.focus({ preventScroll: true }); });
    $('emotes').addEventListener('keydown', e => { const k = [...$('emotes').children], i = k.indexOf(document.activeElement); if (e.key === 'Escape') { this.menue('emotes', false); this.raum.focus({ preventScroll: true }); } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') k[(i + 1) % k.length].focus(); else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') k[(i + k.length - 1) % k.length].focus(); else return; e.preventDefault(); e.stopPropagation(); });
  }
  tonMenue() {
    const s = (name, an, tu) => { const k = el('button', { type: 'button', role: 'switch', 'aria-checked': String(an), onclick: () => k.setAttribute('aria-checked', String(tu())) }, name, el('i')); return k; };
    $('tonmenue').append(s('Musik', this.ton.musikAn, () => this.ton.schalteMusik()), s('Geräusche', this.ton.toeneAn, () => this.ton.schalteToene()), ...(this.sprache.sprechbar ? [s('Agents sprechen laut', this.sprache.vorlesen, () => { const an = this.sprache.schalte(); if (an) this.sprache.sprich(3, 'Hallo, ab jetzt hörst du uns auch.'); return an; })] : []));
    $('w-ton').addEventListener('click', () => this.menue('tonmenue'));
  }

  // ---- Fernseher
  tvDialog() {
    const link = el('input', { id: 'tvlink', placeholder: 'https://www.youtube.com/watch?v=…', 'aria-label': 'YouTube-Link', autocomplete: 'off', required: true });
    this.tvSteuer = el('div', { class: 'aktionen steuer' }); this.tvInfo = el('p', { class: 'von' });
    $('tv').append(el('h2', {}, 'Fernseher'), this.tvInfo, el('form', { class: 'neueskarte', onsubmit: e => { e.preventDefault(); this.versuche(async () => { await this.anfrage('/api/fernseher', 'POST', { link: link.value }); link.value = ''; $('tv').close(); this.raum.focus({ preventScroll: true }); }); } }, link, el('button', { class: 'knopf haupt', type: 'submit' }, 'Einschalten')), this.tvSteuer,
      el('p', { class: 'von klein' }, 'Ihr seht beide dasselbe Video zur selben Zeit. Bist du in diesem Browser bei YouTube angemeldet, läuft es über dein Konto. ', el('a', { href: 'https://www.youtube.com/', target: '_blank', rel: 'noopener' }, 'YouTube öffnen')),
      el('div', { class: 'aktionen' }, el('button', { class: 'knopf leise', type: 'button', onclick: () => $('tv').close() }, 'Schließen')));
  }
  tvStand() {
    const tv = this.stand.tv; this.tvInfo.textContent = tv ? `Läuft gerade, eingeschaltet von ${tv.von}.` : 'Kopiere einen YouTube-Link und füge ihn hier ein.'; $('kinopause').textContent = tv?.laeuft ? 'Pause' : 'Weiter';
    this.tvSteuer.replaceChildren(...(tv ? [el('button', { class: 'knopf', type: 'button', onclick: () => this.fernseher?.pause() }, tv.laeuft ? 'Pause' : 'Weiter'), el('button', { class: 'knopf', type: 'button', onclick: () => { $('tv').close(); this.fernseher?.grossbild(true); } }, 'Groß ansehen'), el('button', { class: 'knopf leise', type: 'button', onclick: () => this.versuche(() => this.anfrage('/api/fernseher', 'POST', { aus: true })) }, 'Ausschalten')] : []));
  }
  kinoleiste() {
    const k = (t, tu, id) => el('button', { class: 'knopf', type: 'button', id, onclick: tu }, t);
    $('kinoleiste').append(el('strong', { id: 'kinotitel' }), k('Zurück 10', () => this.fernseher.spring(-10)), k('Pause', () => this.fernseher.pause(), 'kinopause'), k('Vor 10', () => this.fernseher.spring(10)), k('Zurück ins Büro', () => this.fernseher.grossbild(false)));
    addEventListener('keydown', e => { if (e.key === 'Escape' && this.fernseher?.gross) { this.fernseher.grossbild(false); e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  }

  // ---- Sprechen
  mikro() {
    const b = $('mikro'); if (!this.sprache.hoerbar) { b.hidden = true; return; }
    b.addEventListener('click', () => this.versuche(async () => { if (this.sprache.r) return this.sprache.stopp(); b.setAttribute('aria-pressed', 'true'); try { const vorher = $('text').value; const t = await this.sprache.hoere(x => { $('text').value = `${vorher}${vorher && ' '}${x}`; }); if (!t) this.melde('Ich habe nichts gehört.'); $('text').focus(); } finally { b.setAttribute('aria-pressed', 'false'); } }));
  }
  /** Im Raum: zuhören, abschicken, die Antwort kommt als Sprechblase und auf Wunsch laut. */
  rede(id) {
    if (this.sprache.r) return this.sprache.stopp();
    const h = $('hoert'), t = h.querySelector('span'); t.textContent = 'Ich höre zu …'; h.hidden = false;
    this.versuche(async () => { try { const x = await this.sprache.hoere(y => { t.textContent = y; }); if (!x) return this.melde('Ich habe nichts gehört.'); if (!this.sprache.vorlesen && !this.gefragt) { this.gefragt = true; this.sprache.vorlesen = true; } await this.sendeText(id, x); } finally { h.hidden = true; } });
  }
}
