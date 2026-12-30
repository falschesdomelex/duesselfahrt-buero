import { setzeOptionen, kopfbild, ganzesBild, bilddatei } from './figur.js';
import { VORLAGEN, agentRaum, chefRaum, leitungRaum } from './raum.js';
import { Gesicht, Punkte, welle, wellenhoehe, ausZeichnung } from './punkte.js';
import { spielordner } from './uebergabe.js';
import { Extras } from './extras.js';

const $ = id => document.getElementById(id);
const STATUS = { arbeitet: 'Arbeitet', wartet: 'Wartet', fertig: 'Fertig', fehler: 'Fehler' };
const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
let z, agents = new Map(), raeume = new Map(), gewaehlt = null, reiter = 'chat', verlauf = [];

/** Baut Elemente ohne innerHTML; fremder Text landet damit nie als Code in der Seite. */
function el(typ, eigenschaften = {}, ...kinder) {
  const e = document.createElement(typ);
  for (const [k, v] of Object.entries(eigenschaften)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'svg') e.innerHTML = v; // nur für selbst gezeichnete Grafiken
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kinder.flat().filter(x => x != null && x !== false));
  return e;
}
const voll = a => `${a.vorname} ${a.nachname}`;
const uhrzeit = t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const leitung = () => [...agents.values()].find(a => a.leitung);
const auswahl = () => agents.get(gewaehlt) ?? leitung();

let meldungUhr;
function melde(text) {
  $('meldung').textContent = text;
  $('meldung').classList.add('da');
  clearTimeout(meldungUhr);
  meldungUhr = setTimeout(() => $('meldung').classList.remove('da'), 5000);
}
async function anfrage(weg, methode = 'GET', daten) {
  let a;
  try {
    a = await fetch(weg, { method: methode, ...(daten && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(daten) }) });
  } catch { throw new Error('Das Büro ist gerade nicht erreichbar.'); }
  if (a.status === 401) { location.replace('/login'); throw new Error('Bitte neu anmelden.'); }
  const d = await a.json();
  if (!a.ok) throw new Error(d.fehler);
  return d;
}
const versuche = async tun => { try { return await tun(); } catch (e) { melde(e.message); } };

// ---------------------------------------------------------------- Das Büro in 3D
let szene = null, blick = null, extras = null;
const in3d = () => document.body.dataset.bild === '3d';
/** Sagt der 3D-Ansicht, was gerade los ist. Mehrere Änderungen kurz nacheinander werden zusammengefasst. */
let bestellt = false;
/** Mehrere Claude-Sitzungen am selben Projekt stehen als eine da: die neueste, dazu wie viele es noch gibt. */
function sitzungsgruppen() {
  const g = new Map();
  for (const x of z.sitzungen) {
    const k = `${x.projekt}|${x.auftrag ?? ''}|${x.aktiv}`, d = g.get(k);
    if (!d) g.set(k, { ...x, mehr: 0 }); else { const mehr = d.mehr + 1; g.set(k, x.zeit > d.zeit ? { ...x, mehr } : { ...d, mehr }); }
  }
  return [...g.values()];
}
const mehrText = x => (x.mehr ? `und ${x.mehr} weitere ${x.mehr === 1 ? 'Sitzung' : 'Sitzungen'}` : '');
function zeige3d() {
  if (!szene || bestellt) return;
  bestellt = true;
  queueMicrotask(() => {
    bestellt = false;
    const alle = z.auftraege.flatMap(g => g.aufgaben), sitzungen = sitzungsgruppen().map(x => ({ ...x, zusatz: x.auftrag ? `Auftrag #${x.auftrag}` : mehrText(x) }));
    szene.stand({
      notaus: z.notaus, auswahl: blick,
      personen: [
        ...z.chefs.map(c => {
          const s = c.rolle === 'inhaber' ? sitzungen : [], n = s.filter(x => x.aktiv).reduce((m, x) => m + 1 + x.mehr, 0);
          return { key: `c${c.id}`, art: 'chef', rolle: c.rolle, aussehen: c.aussehen, name: c.name, titel: c.rolle === 'inhaber' ? 'Inhaber' : 'Partner', sitzungen: s,
            status: n ? 'arbeitet' : c.online ? 'da' : 'aus', zeile: n ? (n === 1 ? `Claude arbeitet an ${s.find(x => x.aktiv).projekt}` : `${n} Claude-Sitzungen arbeiten`) : c.online ? (c.id === z.ich.id ? 'Du bist im Büro' : 'Gerade im Büro') : 'Nicht im Büro' };
        }),
        ...[...agents.values()].map(a => ({ key: `a${a.id}`, art: a.leitung ? 'leitung' : 'agent', rolle: a.rolle, aussehen: a.aussehen, status: a.status, name: voll(a), titel: a.rolle, zeile: aufgabenzeile(a) })),
      ],
      karten: [z.auftraege.filter(g => g.aktiv && !g.aufgaben.length).length + alle.filter(x => x.status === 'offen').length, alle.filter(x => x.status === 'laeuft').length + z.auftraege.filter(g => g.selbst && g.aktiv).length, alle.filter(x => x.status === 'fertig').length],
    });
  });
}
/** Man steht vor jemandem und spricht ihn an. null heißt: Auswahl aufheben. */
function ansprechen(key) {
  if (key === 'neu') return einstellen();
  if (!key) { blick = null; return gewaehlt != null ? waehle(null) : zeige3d(); }
  if (key.startsWith('a')) {
    const a = agents.get(Number(key.slice(1))); if (!a) return;
    // Erst begrüßen, beim zweiten Mal gleich schreiben.
    if (blick === key) { document.body.dataset.ansicht = 'seite'; ansichtKnoepfe(); zeigeReiter('chat'); $('an').value = a.id; $('text').focus(); return; }
    szene.sage(key, begruessung(a)); extras.sprache.sprich(a.id, begruessung(a));
    return waehle(a.id);
  }
  const c = z.chefs.find(x => key === `c${x.id}`); if (!c) return;
  blick = key; zeige3d(); if (c.online) szene.geste(2); else melde(`${c.name} ist gerade nicht im Büro.`);
  // Beim Inhaber interessieren die laufenden Claude-Sitzungen, sie stehen in der Einsicht des Teamleiters.
  if (z.sitzungen.length && c.rolle === 'inhaber') { gewaehlt = null; zeigeKopf(); zeigeReiter('einsicht'); }
}
function begruessung(a) {
  if (z.notaus) return 'Der Not-Aus ist an, ich warte.';
  if (a.pc) return a.status === 'arbeitet' ? 'Ich arbeite gerade in Claude mit.' : 'Meine Aufgabe in Claude ist fertig.';
  if (a.status === 'arbeitet') return a.auftrag ? `Ich bin gerade an „${a.auftrag.titel}“.` : 'Ich bin gerade mitten in der Arbeit.';
  if (a.status === 'fehler') return 'Hier klemmt etwas. Schaust du mal?';
  if (a.status === 'fertig') return 'Fertig! Schau es dir gern an.';
  return a.leitung ? 'Moin! Was soll das Team als Nächstes machen?' : 'Ich habe gerade Zeit. Was steht an?';
}
/** Eigener Ort im Raum. Es ist immer nur eine Meldung unterwegs, danach folgt gleich der neueste Stand. */
let ort = null, ortUnterwegs = false;
async function meldeOrt(o) {
  ort = o;
  if (ortUnterwegs) return;
  ortUnterwegs = true;
  while (ort) {
    const jetzt = ort; ort = null;
    try { const a = await fetch('/api/raum', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(jetzt) }); if (a.status === 409) await new Promise(f => setTimeout(f, 1000)), ort ??= jetzt; } catch { /* nach dem Wiederverbinden wird neu gemeldet */ }
  }
  ortUnterwegs = false;
}
/** Was sich vor Ort tun lässt, als Knopf. */
function zeigeTun(t) { for (const [id, x] of [['w-tun', t], ['w-tun2', t?.zweit]]) { $(id).hidden = !x; if (x) $(id).lastChild.textContent = x.text; } }
const gemalt = () => new Promise(f => requestAnimationFrame(() => setTimeout(f)));
let feld = null;
async function ansicht(art) {
  document.body.dataset.bild = art; $('kipp').setAttribute('aria-checked', art === '3d');
  if (art === '3d' && !szene) {
    try {
      const [{ Buero3D }] = await Promise.all([import('./buero3d.js'), document.fonts.load('700 20px Overpass').catch(() => {})]);
      await gemalt(); // Chat und Ladezeichen stehen schon da, bevor die Grafikkarte die Seite aufhält.
      if (!in3d()) return;
      if (!szene) { szene = new Buero3D($('raum3d'), { ich: `c${z.ich.id}`, ansprechen, melde: meldeOrt, tun: zeigeTun, aktion: (n, w) => extras.aktion(n, w), ton: extras.ton, ruhig }); void extras.verbinde(szene); zeige3d(); await null; szene.raumStand(z.raum); await szene.bereite(); }
      if (!in3d()) return;
    } catch (e) { console.warn('3D ist hier nicht möglich:', e); document.body.dataset.bild = art = '2d'; $('kipp').disabled = true; $('kipp').title = '3D ist in diesem Browser nicht möglich'; }
  }
  $('kipp').setAttribute('aria-checked', art === '3d');
  (art === '3d' ? $('stand3d') : document.querySelector('.flur > div')).prepend($('tafel'));
  if (feld) { feld.pause = art === '3d'; feld.weiter(); }
  if (art === '3d') { zeige3d(); await null; if (in3d()) szene.starte(); return; }
  if (szene) { szene.halte(); meldeOrt({ weg: true }); }
  // Das Punktfeld braucht eine eigene Grafikfläche. Sie entsteht erst, wenn der Raum schon zu sehen ist, sonst hinge der Schalter.
  if (!feld) { await gemalt(); await new Promise(f => setTimeout(f, 350)); if (!in3d()) feld ??= neuesFeld(); }
}
const merkeAnsicht = art => { try { localStorage.setItem('buero-ansicht', art); } catch { /* ohne Speicher gilt die Wahl bis zum Neuladen */ } ansicht(art); };
$('kipp').addEventListener('click', () => { document.body.dataset.ansicht = 'buero'; ansichtKnoepfe(); merkeAnsicht(in3d() ? '2d' : '3d'); });
const imRaum = (id, tun) => $(id).addEventListener('click', () => { tun(); $('raum3d').querySelector('canvas').focus({ preventScroll: true }); });
imRaum('w-tun', () => szene.nutze());
imRaum('w-tun2', () => szene.nutze(true));
imRaum('w-ganz', () => szene.uebersicht());
// Escape beim Schreiben führt zurück in den Raum
$('text').addEventListener('keydown', e => { if (e.key === 'Escape' && in3d()) $('raum3d').querySelector('canvas').focus({ preventScroll: true }); });
// Steuerkreuz fürs Handy: ganz außen wird gerannt
{
  const s = $('stick'), knauf = s.firstElementChild;
  let finger = null;
  const lenke = e => {
    const k = s.getBoundingClientRect(), r = k.width / 2; let x = (e.clientX - k.left - r) / r, y = (e.clientY - k.top - r) / r; const w = Math.hypot(x, y);
    if (w > 1) { x /= w; y /= w; }
    knauf.style.transform = `translate(${x * r * 0.6}px, ${y * r * 0.6}px)`;
    if (szene?.automat?.an) { if (Math.abs(x) > 0.5 && !s.gelenkt) { s.gelenkt = true; szene.automat.lenke(Math.sign(x)); } else if (Math.abs(x) < 0.3) s.gelenkt = false; }
    if (szene) { szene.stick = [x, -y]; szene.stickRennt = w > 0.92; szene.beruehrt = performance.now(); szene.schmutzig = true; }
  };
  s.addEventListener('pointerdown', e => { finger = e.pointerId; s.setPointerCapture(finger); lenke(e); });
  s.addEventListener('pointermove', e => { if (e.pointerId === finger) lenke(e); });
  const los = e => { if (e.pointerId !== finger) return; finger = null; s.gelenkt = false; knauf.style.transform = ''; if (szene) { szene.stick = [0, 0]; szene.stickRennt = false; } };
  s.addEventListener('pointerup', los); s.addEventListener('pointercancel', los); s.addEventListener('contextmenu', e => e.preventDefault());
}
$('w-figur').addEventListener('click', () => aussehenDialog({ chef: z.chefs.find(c => c.id === z.ich.id) }));
document.addEventListener('visibilitychange', () => { if (szene && in3d()) document.hidden ? szene.halte() : szene.starte(); });
const einstellen = () => versuche(async () => aussehenDialog({ neu: { ...await anfrage('/api/vorschlag', 'POST', {}), rolle: '' } }));

// ---------------------------------------------------------------- Räume
function aufgabenzeile(a) {
  if (a.hinweis && (a.status !== 'arbeitet' || !a.auftrag)) return a.hinweis;
  if (a.auftrag) return `#${a.auftrag.id} ${a.auftrag.titel}`;
  return a.leitung ? a.hinweis || 'Bereit für Aufträge' : 'Wartet auf eine Aufgabe';
}

function male(bild, { html, lage }) {
  bild.innerHTML = html;
  for (const [k, v] of Object.entries(lage)) bild.style.setProperty(k, v);
  return bild;
}

function zeigeAgent(a) {
  let raum = raeume.get(a.id);
  if (!raum) {
    raum = el('button', { class: a.leitung ? 'raum gross' : 'raum', type: 'button', onclick: () => waehle(a.id) },
      el('span', { class: 'bild' }),
      el('span', { class: 'schild' }, el('b'), el('i', { class: 'rolle' }), el('span', { class: 'aufgabe' })));
    raeume.set(a.id, raum);
    (a.leitung ? $('leitung') : $('team')).insertBefore(raum, a.leitung ? null : $('neu'));
  }
  const bildstand = JSON.stringify([a.aussehen, a.rolle]);
  if (raum.dataset.bild !== bildstand) {
    raum.dataset.bild = bildstand;
    male(raum.querySelector('.bild'), a.leitung ? leitungRaum(a) : agentRaum(a));
  }
  raum.dataset.status = a.status;
  raum.querySelector('b').textContent = voll(a);
  raum.querySelector('.rolle').textContent = a.rolle;
  raum.querySelector('.aufgabe').textContent = aufgabenzeile(a);
  raum.setAttribute('aria-label', `${voll(a)}, ${a.rolle}, ${STATUS[a.status]}: ${aufgabenzeile(a)}`);
  raum.classList.toggle('gewaehlt', a.id === auswahl()?.id);
  zeige3d();
}

function zeigeChefs() {
  $('chefs').replaceChildren(...z.chefs.map((c, i) => {
    const ich = c.id === z.ich.id;
    return el(ich ? 'button' : 'div', {
      class: `raum gross chef ${c.rolle}`, 'data-status': c.online ? 'arbeitet' : 'aus', ...(ich && { type: 'button', onclick: () => aussehenDialog({ chef: c }), title: 'Eigene Figur ändern' }),
    }, male(el('span', { class: 'bild' }), chefRaum(c, i + 1)),
      el('span', { class: 'schild' }, el('b', {}, c.name), c.name.toLowerCase() !== c.rolle && el('i', { class: 'rolle' }, c.rolle === 'inhaber' ? 'Inhaber' : 'Partner'),
        el('span', { class: 'aufgabe' }, c.online ? (ich ? 'Du bist im Büro' : 'Gerade im Büro') : 'Nicht im Büro')));
  }));
  zeige3d();
}

function zeigeTafel() {
  const team = [...agents.values()].filter(a => !a.leitung);
  document.body.classList.toggle('viele', team.length > 12);
  $('tafel').replaceChildren(...Object.entries({ arbeitet: 'Arbeiten', fertig: 'Fertig', fehler: 'Fehler', wartet: 'Warten' }).map(([s, name]) =>
    { const n = team.filter(a => a.status === s).length; return el('div', { 'data-art': s, 'data-null': n === 0 }, el('dt', {}, name), el('dd', {}, String(n))); }));
}

/** Haarlinie mit leuchtendem Punkt am Ende. Bleibt stehen, damit der Punkt wandert statt springt. */
function faden(name, ...zusatz) {
  const e = el('span', { class: 'faden', role: 'progressbar', 'aria-label': name, 'aria-valuemin': 0, 'aria-valuemax': 100 }, el('b'), el('i'), ...zusatz);
  e.stelle = p => { e.style.setProperty('--p', p); e.setAttribute('aria-valuenow', Math.round(p)); };
  return e;
}

// ---------------------------------------------------------------- Punkte: Feld im Flur und Porträt
const lichter = new Map();
/** Entsteht erst, wenn jemand die flache Ansicht öffnet. */
function neuesFeld() {
  const feld = new Punkte($('feld'), { anzahl: 3000, groesse: 1.7 });
  if (!feld.ok) return feld;
  feld.beiGroesse = () => { feld.mitte = [0, -feld.hoehe * 0.56]; feld.masz = Math.max(0.5, Math.min(0.8, feld.breite / 900)); };
  feld.beiGroesse();
  feld.zu(welle(3000, { links: -760, rechts: 760, reihen: 26, y: 128, tiefe: 1100, hell: 0.62 }), { dauer: 1.8 });
  feld.proBild = zeit => {
    const team = [...agents.values()].filter(a => !a.leitung), breite = feld.breite / feld.masz;
    for (const id of lichter.keys()) if (!agents.has(id)) lichter.delete(id);
    feld.lichter = team.map((a, i) => {
      const l = lichter.get(a.id) ?? { x: 0, hell: 0, groesse: 10, phase: 0 };
      lichter.set(a.id, l);
      const wach = a.status === 'arbeitet' && !z.notaus;
      l.phase += wach ? 0.011 : 0;
      const zx = (-0.47 + 0.94 * ((i + 0.5) / team.length)) * breite + Math.sin(l.phase) * Math.min(90, breite * 0.3 / team.length);
      l.x = l.gesetzt ? l.x + (zx - l.x) * 0.06 : zx; l.gesetzt = true;
      l.hell += ((z.notaus ? 0.25 : { arbeitet: 1, fertig: 0.85, fehler: 1, wartet: 0.4 }[a.status]) - l.hell) * 0.05;
      l.groesse += ((wach ? 58 + Math.sin(zeit * 2.4 + i) * 7 : a.status === 'wartet' ? 30 : 46) - l.groesse) * 0.08;
      const tief = (i % 3) * 70, n = 900 / (900 + tief), y = 128 + wellenhoehe(l.x, tief, zeit) - (wach ? 9 : 3);
      return { x: l.x * n * feld.masz + feld.mitte[0], y: y * n * feld.masz + feld.mitte[1], groesse: l.groesse, hell: l.hell, warn: a.status === 'fehler' };
    });
  };
  return feld;
}

const N_KOPF = 3400;
const portraet = { stand: null, uhr: 0, gesicht: el('div', { class: 'gesicht' }) };
/** Das Gesicht der gewählten Person. Beim Wechsel zerfällt das alte in Punkte, die zum neuen zusammenfließen. */
function zeigePortraet(a, kasten) {
  const stand = JSON.stringify(a.aussehen), p = portraet;
  if (p.stand === stand) return;
  const erstes = p.stand === null;
  p.stand = stand;
  if (erstes) {
    const leinwand = el('canvas', { 'aria-hidden': 'true' });
    kasten.append(leinwand, p.gesicht);
    p.wolke = new Gesicht(leinwand, N_KOPF, 22);
  }
  if (erstes || ruhig) p.gesicht.innerHTML = kopfbild(a.aussehen);
  if (ruhig) return;
  const bild = new Image(288, 288);
  bild.onload = () => {
    if (p.stand !== stand) return;
    const f = ausZeichnung(N_KOPF, 288, 288, g => { g.beginPath(); g.arc(144, 144, 143, 0, 7); g.clip(); g.drawImage(bild, 0, 0, 288, 288); }, { kanten: 1.2, flaeche: 0.3, hell: 1 });
    const masz = kasten.clientWidth * 0.76 / 288;
    if (erstes) return p.wolke.setze(f, masz || 0.35);
    if (!masz) p.gesicht.innerHTML = kopfbild(a.aussehen);
    p.wolke.zu(f, masz, 0.9);
    kasten.classList.add('fliesst');
    clearTimeout(p.uhr);
    p.uhr = setTimeout(() => {
      p.gesicht.innerHTML = kopfbild(a.aussehen);
      kasten.classList.remove('fliesst');
      p.uhr = setTimeout(() => { p.wolke.pause = true; }, 700);
    }, 720);
  };
  bild.src = bilddatei(a.aussehen);
}
// ---------------------------------------------------------------- Seitenleiste
const RING = `<svg class="ring" viewBox="0 0 132 132" aria-hidden="true"><circle class="spur" cx="66" cy="66" r="62"/><g transform="rotate(-90 66 66)"><circle class="bahn" cx="66" cy="66" r="62" pathLength="100"/></g><g class="zeiger"><circle class="hof" cx="66" cy="4" r="4"/><circle cx="66" cy="4" r="2.8"/></g></svg>`;
const kopf = { name: el('h2'), rolle: el('p'), zurueck: el('button', { class: 'knopf leise', type: 'button', onclick: () => waehle(null) }, 'Zum Teamleiter'),
  portraet: el('div', { class: 'portraet', svg: RING }), laune: faden('Laune'), zustand: el('p', { class: 'zustand' }), was: el('p', { class: 'was' }), jetzt: el('p', { class: 'jetzt' }), zahl: el('span', { class: 'zahl' }) };
kopf.text = el('div', {}, kopf.name, kopf.rolle, kopf.zurueck);
kopf.launezeile = el('div', { class: 'laune' }, 'Laune', kopf.laune);
kopf.karte = el('div', { class: 'karte' }, kopf.zustand, kopf.was, kopf.jetzt, kopf.zahl);
$('kopf').append(el('div', { class: 'person' }, kopf.text, kopf.portraet), kopf.launezeile, kopf.karte);

function zeigeKopf() {
  const a = auswahl(), k = kopf;
  const probleme = [...agents.values()].filter(x => x.status === 'fehler').length;
  const anteil = a.auftrag && a.schritte.length ? Math.min(100, Math.round(((a.schrittNr + (a.status === 'fertig' ? 1 : 0.4)) / a.schritte.length) * 100)) : 0;
  if (k.wer !== a.id) {
    if (k.wer != null) for (const t of [k.text, k.karte]) t.animate([{ opacity: 0, transform: 'translateX(14px)' }, { opacity: 1, transform: 'none' }], { duration: ruhig ? 0 : 480, easing: 'cubic-bezier(.22,.8,.24,1)' });
    k.wer = a.id;
  }
  k.name.textContent = voll(a); k.rolle.textContent = a.rolle; k.zurueck.hidden = a.leitung;
  k.launezeile.hidden = !a.leitung; k.laune.stelle(z.notaus ? 25 : Math.max(15, 92 - probleme * 24));
  k.karte.dataset.status = z.notaus ? 'wartet' : a.status;
  k.zustand.textContent = z.notaus ? 'Angehalten' : STATUS[a.status];
  k.was.textContent = a.auftrag?.titel ?? (a.hinweis || (a.leitung ? 'Bereit für Aufträge' : 'Gerade keine Aufgabe'));
  k.jetzt.textContent = !a.auftrag ? '' : a.status === 'fehler' ? a.hinweis : a.schritte[a.schrittNr] ?? '';
  k.zahl.textContent = a.auftrag && a.schritte.length ? `${Math.min(a.schritte.length, a.schrittNr + 1)}/${a.schritte.length}` : '';
  k.portraet.style.setProperty('--p', anteil);
  k.portraet.classList.toggle('ohne', !anteil);
  zeigePortraet(a, k.portraet);
}
const dollar = n => `${n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
const diffBild = zeilen => el('pre', { class: 'diff' }, zeilen.map(([art, t]) => el('span', { class: { '+': 'plus', '-': 'minus', '@': 'dateikopf' }[art] ?? '' }, art === '@' ? `${t}\n` : `${art} ${t}\n`)));
/** Ohne API-Key bestätigt der Inhaber jeden Auftrag. Dann öffnet sich Claude auf seinem PC mit dem fertigen Text, absenden muss er ihn selbst. */
const kopiere = async (text, meldung) => { try { await navigator.clipboard.writeText(text); melde(meldung); } catch { oeffne(el('div', {}, el('h2', {}, 'Bitte kopieren'), el('textarea', { rows: 9, readonly: true, class: 'breit' }, text), el('div', { class: 'aktionen' }, schliessen()))); } };
const auftragstext = (...l) => l.length === 1 ? `Büro-Auftrag #${l[0].id} von ${l[0].von}:\n\n${l[0].titel}\n\nBitte setz das im Spiel um, probiere es aus und fass am Ende kurz zusammen, was sich geändert hat.`
  : `${l.map(g => `Büro-Auftrag #${g.id} von ${g.von}:\n\n${g.titel}`).join('\n\n---\n\n')}\n\n---\n\nBitte setz diese ${l.length} Aufträge nacheinander im Spiel um, probiere jeden aus und fass am Ende zu jedem kurz zusammen, was sich geändert hat.`;
const mitnehmen = (...l) => kopiere(auftragstext(...l), 'Kopiert. Füge den Text jetzt in eine offene Claude-Sitzung im Spielordner ein.');
const claudeLink = (...l) => `claude://code/new?q=${encodeURIComponent(auftragstext(...l))}${spielordner() ? `&folder=${encodeURIComponent(spielordner())}` : ''}`;
const oeffneClaude = (...l) => { location.href = claudeLink(...l); melde(spielordner() ? 'Claude öffnet sich. Ordner bestätigen und den Text absenden.' : 'Claude öffnet sich. Spielordner wählen und den Text absenden.'); };
/** Ein Chat für alles, was bereitliegt. Oder der Text wandert in einen Chat, der schon offen ist. */
const starteInClaude = (l, kopie = false) => versuche(async () => { for (const g of l) await selbst(g, 'nimm'); if (kopie) mitnehmen(...l); else oeffneClaude(...l); });
const bereitListe = () => { const l = z.auftraege.filter(g => g.frei && !g.unbestaetigt).reverse(); return z.ich.rolle === 'inhaber' && z.hinweis && l.length > 0 && el('div', { class: 'bereit' }, el('p', {}, l.length === 1 ? 'Ein Auftrag liegt bereit.' : `${l.length} Aufträge liegen bereit.`), el('div', { class: 'aktionen' }, el('button', { class: 'knopf haupt', type: 'button', onclick: () => starteInClaude(l) }, l.length === 1 ? 'In Claude starten' : 'Alle in einem Chat starten'), el('button', { class: 'knopf', type: 'button', onclick: () => starteInClaude(l, true) }, 'Für offenen Chat kopieren'))); };
const selbst = (g, aktion, bericht) => anfrage(`/api/auftraege/${g.id}/selbst`, 'POST', { aktion, bericht });
const berichtDialog = g => {
  const text = el('textarea', { rows: 5, maxlength: 2000, required: true, class: 'breit', placeholder: 'Zum Beispiel: Die Hupe ist lauter und klingt tiefer.' });
  oeffne(el('form', { onsubmit: e => { e.preventDefault(); versuche(async () => { await selbst(g, 'fertig', text.value); $('dialog').close(); }); } }, el('h2', {}, `Auftrag #${g.id} ist erledigt`),
    el('label', { class: 'feld' }, 'Was hat sich geändert? Der Bericht erscheint im Team-Chat.', text), el('div', { class: 'aktionen' }, schliessen('Zurück'), el('button', { class: 'knopf haupt', type: 'submit' }, 'Melden'))));
};
const schliessen = (name = 'Schließen') => el('button', { class: 'knopf leise', type: 'button', onclick: () => $('dialog').close() }, name);
/** Aufträge mit ihren Teilaufgaben: wer macht was, worauf wird gewartet, was ist fertig. */
function auftragsBild(g) {
  const fertig = g.aufgaben.filter(x => x.status === 'fertig').length;
  const linie = faden(`Fortschritt von Auftrag ${g.id}`);
  const meins = z.ich.rolle === 'inhaber';
  linie.stelle(!g.aktiv ? 100 : g.selbst ? 50 : g.aufgaben.length ? Math.min(94, 12 + 76 * fertig / g.aufgaben.length) : 5);
  return el('li', { class: g.aktiv ? 'auftrag laeuft' : 'auftrag', 'data-stand': g.freigabe || g.status },
    el('p', { class: 'kopfzeile' }, el('b', {}, `#${g.id}`), el('span', {}, g.titel)),
    el('p', { class: 'von' }, `${g.stand}. Von ${g.von}${g.kosten ? `, bisher ${dollar(g.kosten)}` : ''}`),
    g.aktiv && linie,
    g.bericht && el('p', { class: 'bericht' }, g.bericht),
    g.aufgaben.length > 0 && el('ul', { class: 'aufgaben' }, g.aufgaben.map(x => {
      const wer = agents.get(x.agent);
      return el('li', { 'data-status': x.status }, el('span', { class: 'punkt', 'aria-hidden': 'true' }),
        el('span', {}, x.titel, el('small', {}, [wer ? voll(wer) : 'Nicht zugeteilt', { offen: x.warum.replace(/^Wartet/, 'wartet') || 'als Nächstes', laeuft: 'arbeitet daran', fertig: 'fertig', fehler: 'nicht fertig geworden' }[x.status]].join(', '))));
    })),
    el('div', { class: 'aktionen' },
      meins && g.unbestaetigt && el('button', { class: 'knopf haupt', type: 'button', onclick: () => versuche(async () => { await selbst(g, 'bestaetige'); melde(z.hinweis ? `Auftrag #${g.id} ist bestätigt. Du kannst ihn jetzt oder später mit anderen zusammen starten.` : `Auftrag #${g.id} ist bestätigt, das Team fängt an.`); }) }, 'Bestätigen'),
      meins && g.frei && !g.unbestaetigt && (!z.hinweis || z.auftraege.filter(x => x.frei && !x.unbestaetigt).length > 1) && el('button', { class: 'knopf', type: 'button', onclick: () => starteInClaude([g]) }, z.hinweis ? 'Nur diesen starten' : 'Selbst bearbeiten'),
      meins && g.selbst && [el('button', { class: 'knopf', type: 'button', onclick: () => oeffneClaude(g) }, 'Claude noch einmal öffnen'), el('button', { class: 'knopf', type: 'button', onclick: () => berichtDialog(g) }, 'Erledigt melden'),
        el('button', { class: 'knopf leise', type: 'button', onclick: () => mitnehmen(g) }, 'Text kopieren'), el('button', { class: 'knopf leise', type: 'button', onclick: () => versuche(() => selbst(g, 'zurueck')) }, 'Zurücklegen')],
      g.ergebnis && el('button', { class: g.freigabe === 'offen' ? 'knopf haupt' : 'knopf', type: 'button', onclick: () => ergebnisDialog(g.id) }, 'Ergebnis ansehen'),
      g.aktiv && el('button', { class: 'knopf leise', type: 'button', onclick: () => frage(`Auftrag #${g.id} abbrechen?`, 'Alle Aufgaben dazu werden beendet. Vom bisherigen Ergebnis wird nichts übernommen.', 'Auftrag abbrechen', () => anfrage(`/api/auftraege/${g.id}/abbruch`, 'POST', {})) }, meins && g.unbestaetigt ? 'Ablehnen' : 'Abbrechen')));
}
const FREIGABE = { offen: 'Wartet auf Freigabe', uebernommen: 'Übernommen', verworfen: 'Nicht übernommen' };

/** Ergebnis eines Auftrags ansehen; der Inhaber entscheidet hier. */
const ergebnisDialog = id => versuche(async () => {
  const e = await anfrage(`/api/auftraege/${id}`);
  const entscheide = ja => versuche(async () => { await anfrage(`/api/auftraege/${id}/freigabe`, 'POST', { ja }); $('dialog').close(); });
  const darf = e.freigabe === 'offen' && z.ich.rolle === 'inhaber';
  oeffne(el('div', { class: 'ergebnis' }, el('h2', {}, `Ergebnis von Auftrag #${e.id}`),
    el('p', {}, e.titel), el('p', { class: 'von' }, `Von ${e.von}, Kosten ${dollar(e.kosten)}. ${FREIGABE[e.freigabe] ?? ''}`),
    e.pruefung && el('section', { class: 'pruefung', 'data-ok': String(e.pruefung.ok) }, el('h3', {}, e.pruefung.ok ? 'Vom Teamleiter geprüft' : 'Hinweis vom Teamleiter'), el('p', {}, e.pruefung.bericht),
      el('p', { class: 'von' }, e.bau ? 'Bauprobe fehlgeschlagen' : 'Bauprobe erfolgreich')),
    el('ul', { class: 'liste' }, e.dateien.map(d => el('li', {}, el('code', {}, d.pfad), el('small', {}, ` ${d.art}`)))),
    diffBild(e.diff), e.gekuerzt && el('p', { class: 'leer' }, 'Die Anzeige ist gekürzt. Es gibt weitere Änderungen.'),
    el('div', { class: 'aktionen' },
      el('button', { class: 'knopf leise', type: 'button', onclick: () => $('dialog').close() }, 'Schließen'),
      darf && el('button', { class: 'knopf gefahr', type: 'button', onclick: () => entscheide(false) }, 'Nicht übernehmen'),
      darf && el('button', { class: 'knopf haupt', type: 'button', onclick: () => entscheide(true) }, 'Übernehmen'))));
});

function zeigeEinsicht() {
  const a = auswahl(), ziel = $('einsicht'), oben = ziel.scrollTop;
  if (a.leitung) {
    const offene = z.auftraege.filter(g => g.aktiv || g.freigabe === 'offen'), alte = z.auftraege.filter(g => !offene.includes(g));
    ziel.replaceChildren(...[offene.length > 0 && el('section', {}, el('h3', {}, 'Aufträge'), bereitListe(), el('ul', { class: 'auftraege' }, offene.map(auftragsBild))),
    z.sitzungen.length > 0 && el('section', {}, el('h3', {}, `Claude-Sitzungen von ${z.chefs.find(c => c.rolle === 'inhaber').name}`), el('ul', { class: 'sitzungen' }, sitzungsgruppen().map(x =>
      el('li', { 'data-aktiv': String(x.aktiv) }, el('span', { class: 'punkt', 'aria-hidden': 'true' }), el('span', {}, el('b', {}, x.projekt), x.auftrag && ` für Auftrag #${x.auftrag}`, el('small', {}, x.tut), x.datei && el('code', {}, x.datei), x.mehr > 0 && el('small', {}, mehrText(x))))))),
    alte.length > 0 && el('section', {}, el('h3', {}, 'Abgeschlossene Aufträge'), el('ul', { class: 'auftraege' }, alte.map(auftragsBild))),
    el('h3', {}, 'Wer macht gerade was?'), el('ul', { class: 'uebersicht' }, [...agents.values()].filter(x => !x.leitung).map(x =>
      el('li', {}, el('button', { type: 'button', 'data-status': x.status, onclick: () => waehle(x.id) },
        el('span', { class: 'rund klein', svg: kopfbild(x.aussehen) }),
        el('span', {}, el('b', {}, voll(x)), el('small', {}, aufgabenzeile(x)), x.datei && x.status !== 'fertig' && el('code', {}, x.datei)),
        el('em', {}, STATUS[x.status])))),
    ), el('button', { class: 'knopf', type: 'button', onclick: () => aussehenDialog({ agent: a }) }, 'Figur ändern')].filter(Boolean));
  } else {
    ziel.replaceChildren(...[
      a.auftrag ? el('section', {}, el('h3', {}, `Auftrag #${a.auftrag.id}`), el('p', {}, a.auftrag.titel), el('p', { class: 'von' }, `Von ${a.auftrag.von}${a.auftrag.kosten ? `, bisher ${dollar(a.auftrag.kosten)}` : ''}`),
        a.auftrag.freigabe && el('p', { class: 'freigabe' }, FREIGABE[a.auftrag.freigabe], el('button', { class: 'knopf', type: 'button', onclick: () => ergebnisDialog(a.auftrag.id) }, 'Ergebnis ansehen'))) : el('p', { class: 'leer' }, aufgabenzeile(a)),
      a.schritte.length > 0 && el('section', {}, el('h3', {}, 'Schritte'), el('ol', { class: 'schritte' }, a.schritte.map((s, i) => {
        const stand = i < a.schrittNr || a.status === 'fertig' ? 'erledigt' : i === a.schrittNr ? (a.status === 'fehler' ? 'fehler' : 'jetzt') : 'offen';
        return el('li', { class: stand, ...(i === a.schrittNr && { 'aria-current': 'step' }) }, s);
      }))),
      a.datei && el('section', {}, el('h3', {}, 'Bearbeitete Datei'), el('code', { class: 'datei' }, a.datei)),
      a.diff.length > 0 && el('section', {}, el('h3', {}, z.testbetrieb ? 'Änderungen (Beispiel)' : 'Änderungen'), diffBild(a.diff)),
      a.claude && z.ich.rolle === 'inhaber' && el('section', {}, el('h3', {}, 'In Claude'), el('p', {}, `${a.vorname} ist dort als Subagent angelegt. In einer Sitzung direkt ansprechen mit:`), el('code', { class: 'datei' }, `@agent-${a.claude}`)),
      a.warteschlange.length > 0 && el('section', {}, el('h3', {}, 'Als Nächstes'), el('ul', { class: 'liste' }, a.warteschlange.map(w => el('li', {}, `#${w.id} ${w.titel}`, el('small', {}, ` ${w.warum || `von ${w.von}`}`))))),
      el('section', {}, el('h3', {}, 'Verlauf'), verlauf.length ? el('ul', { class: 'verlauf' }, verlauf.map(v => el('li', { class: v.art }, el('time', {}, uhrzeit(v.zeit)), v.text))) : el('p', { class: 'leer' }, 'Noch keine Einträge')),
      el('div', { class: 'aktionen' },
        el('button', { class: 'knopf haupt', type: 'button', onclick: () => { $('an').value = a.id; zeigeReiter('chat'); $('text').focus(); } }, 'Schreiben'),
        el('button', { class: 'knopf', type: 'button', onclick: () => aussehenDialog({ agent: a }) }, 'Bearbeiten'),
        !z.testbetrieb && !a.pc && a.status === 'arbeitet' && el('button', { class: 'knopf', type: 'button', onclick: () => a.auftrag
          ? frage(`Auftrag #${a.auftrag.id} abbrechen?`, 'Alle Aufgaben dazu werden beendet. Vom bisherigen Ergebnis wird nichts übernommen.', 'Auftrag abbrechen', () => anfrage(`/api/agents/${a.id}/abbruch`, 'POST', {}))
          : versuche(() => anfrage(`/api/agents/${a.id}/abbruch`, 'POST', {})) }, 'Abbrechen'),
        z.ich.rolle === 'inhaber' && el('button', { class: 'knopf gefahr', type: 'button', onclick: () => entfernenDialog(a) }, 'Entfernen')),
    ].filter(Boolean));
  }
  ziel.scrollTop = oben;
}

function zeigeReiter(name) {
  reiter = name;
  for (const r of ['chat', 'einsicht']) {
    $(r).hidden = r !== name;
    $(`r-${r}`).setAttribute('aria-selected', String(r === name));
  }
  if (name === 'einsicht') zeigeEinsicht(); else nachUnten(true);
}

async function waehle(id) {
  gewaehlt = id;
  verlauf = [];
  for (const [rid, raum] of raeume) raum.classList.toggle('gewaehlt', rid === auswahl().id);
  $('an').value = auswahl().id;
  zeigeKopf();
  zeigeReiter(id == null ? 'chat' : 'einsicht');
  if (id != null && !in3d()) document.body.dataset.ansicht = 'seite', ansichtKnoepfe();
  blick = id == null ? null : `a${id}`;
  zeige3d();
  const a = auswahl();
  if (!a.leitung) {
    const v = await versuche(() => anfrage(`/api/agents/${a.id}/verlauf`));
    if (v && auswahl()?.id === a.id) { verlauf = v; if (reiter === 'einsicht') zeigeEinsicht(); }
  }
}

function zeigeEmpfaenger() {
  const vorher = $('an').value;
  $('an').replaceChildren(...[...agents.values()].map(a => el('option', { value: a.id }, a.leitung ? `${voll(a)} (Teamleiter)` : `${voll(a)} (${a.rolle})`)));
  if (agents.has(Number(vorher))) $('an').value = vorher;
}

// ---------------------------------------------------------------- Chat
function nachrichtBild(n) {
  const quelle = n.von_typ === 'konto' ? z.chefs.find(c => c.id === n.von_id) : agents.get(n.von_id);
  return quelle ? el('span', { class: 'rund klein', svg: kopfbild(quelle.aussehen) }) : el('span', { class: 'rund klein leerbild' }, n.von_name.slice(0, 1));
}
function neueNachricht(n, live = false) {
  const eigene = n.von_typ === 'konto' && n.von_id === z.ich.id;
  const unten = istUnten();
  const zeile = el('li', { class: `${eigene ? 'eigene' : ''} ${n.von_typ === 'konto' ? 'mensch' : ''}` }, nachrichtBild(n),
    el('div', {}, el('p', { class: 'wer' }, el('b', {}, eigene ? 'Du' : n.von_name), n.an_name && ` an ${n.an_name}`, el('time', {}, uhrzeit(n.zeit))),
      el('p', { class: 'text' }, n.von_typ === 'konto' && n.auftrag_id && el('span', { class: 'marke-auftrag' }, `Auftrag #${n.auftrag_id}`), n.text)));
  $('nachrichten').append(zeile);
  if (live && !ruhig) zeile.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.22,.8,.24,1)' });
  while ($('nachrichten').children.length > 250) $('nachrichten').firstChild.remove();
  if (unten || eigene) nachUnten(true);
}
let amEnde = true;
const istUnten = () => amEnde;
const nachUnten = ja => { if (ja) $('nachrichten').scrollTop = $('nachrichten').scrollHeight; };

// Wer unten steht, bleibt unten, auch wenn sich die Höhe des Chats ändert.
$('nachrichten').addEventListener('scroll', e => { const l = e.target; amEnde = l.scrollHeight - l.scrollTop - l.clientHeight < 80; });
new ResizeObserver(() => nachUnten(amEnde)).observe($('nachrichten'));

$('eingabe').addEventListener('submit', e => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (!text) { $('text').focus(); return; }
  versuche(async () => {
    await anfrage('/api/nachrichten', 'POST', { an: Number($('an').value), text, auftrag: $('alsauftrag').checked });
    $('text').value = '';
  });
});
$('text').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('eingabe').requestSubmit(); } });
$('alsauftrag').addEventListener('change', e => { $('text').placeholder = e.target.checked ? 'Was soll erledigt werden?' : 'Nachricht schreiben'; });

// ---------------------------------------------------------------- Dialoge
const MERKMALE = { haut: 'Hautton', haarfarbe: 'Haarfarbe', frisur: 'Frisur', augen: 'Augenfarbe', bart: 'Bart', brille: 'Brille', kopf: 'Auf dem Kopf', kleidung: 'Kleidung', farbe: 'Farbe der Kleidung', deko: 'Auf dem Schreibtisch' };

function merkmalWahl(aussehen, geaendert) {
  return Object.entries(MERKMALE).map(([m, name]) => {
    const liste = z.optionen[m];
    if (liste[0].farbe) {
      return el('fieldset', { class: 'farben' }, el('legend', {}, name), liste.map(o => {
        const knopf = el('input', { type: 'radio', name: m, value: o.id, 'aria-label': o.label, title: o.label, checked: aussehen[m] === o.id, onchange: () => geaendert(m, o.id) });
        knopf.style.setProperty('--farbe', o.farbe);
        return knopf;
      }));
    }
    const s = el('select', { onchange: e => geaendert(m, e.target.value) }, liste.map(o => el('option', { value: o.id, selected: aussehen[m] === o.id }, o.label)));
    return el('label', { class: 'feld' }, name, s);
  });
}

/** Ein Dialog für drei Fälle: neuer Agent, bestehender Agent, eigene Chef-Figur. */
function aussehenDialog({ agent, chef, neu }) {
  let stand = neu ?? agent ?? { aussehen: chef.aussehen };
  let aussehen = { ...stand.aussehen };
  const vorschau = el('div', { class: 'vorschau' }), wahl = el('div', { class: 'merkmale' });
  const zeichne = () => { vorschau.innerHTML = ganzesBild(aussehen); };
  const fuelle = () => { wahl.replaceChildren(...merkmalWahl(aussehen, (m, w) => { aussehen[m] = w; zeichne(); })); zeichne(); };
  const vor = el('input', { maxlength: 30, required: true, value: stand.vorname ?? '' }), nach = el('input', { maxlength: 30, required: true, value: stand.nachname ?? '' });
  const rolle = el('input', { maxlength: 30, required: true, list: 'rollen', placeholder: 'z. B. Grafik', value: stand.rolle ?? '' });
  const herkunft = el('select', {}, el('option', { value: '' }, 'Zufällig'), z.herkuenfte.map(h => el('option', { value: h.id }, h.label)));
  let herkunftId = stand.herkunft;

  const wuerfeln = () => versuche(async () => {
    const v = await anfrage('/api/vorschlag', 'POST', { herkunft: (neu ? herkunft.value : herkunftId) || undefined, ...(agent && { vorname: vor.value }) });
    aussehen = v.aussehen;
    if (neu) { vor.value = v.vorname; nach.value = v.nachname; herkunftId = v.herkunft; }
    fuelle();
  });
  herkunft.addEventListener('change', wuerfeln);

  const form = el('form', { method: 'dialog', class: 'figurform', onsubmit: e => {
    e.preventDefault();
    versuche(async () => {
      const daten = { vorname: vor.value, nachname: nach.value, rolle: rolle.value, aussehen };
      if (neu) { const { id } = await anfrage('/api/agents', 'POST', { ...daten, herkunft: herkunftId }); $('dialog').close(); setTimeout(() => { if (in3d()) waehle(id); else raeume.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 300); return; }
      if (chef) await anfrage('/api/ich', 'PATCH', { aussehen });
      else await anfrage(`/api/agents/${agent.id}`, 'PATCH', agent.leitung ? { vorname: vor.value, nachname: nach.value, aussehen } : daten);
      $('dialog').close();
    });
  } },
    el('h2', {}, neu ? 'Neuen Agent einstellen' : chef ? 'Deine Figur' : `${voll(agent)} bearbeiten`),
    el('div', { class: 'spalten' },
      el('div', { class: 'links' }, vorschau, el('button', { class: 'knopf', type: 'button', onclick: wuerfeln }, neu ? 'Neu würfeln' : 'Aussehen würfeln')),
      el('div', { class: 'rechts' },
        !chef && el('div', { class: 'felder' },
          neu && el('label', { class: 'feld' }, 'Namensherkunft', herkunft),
          !agent?.leitung && el('label', { class: 'feld' }, 'Rolle', rolle),
          el('label', { class: 'feld' }, 'Vorname', vor), el('label', { class: 'feld' }, 'Nachname', nach),
          el('datalist', { id: 'rollen' }, z.rollen.map(r => el('option', { value: r })))),
        wahl)),
    el('div', { class: 'aktionen' }, el('button', { class: 'knopf leise', type: 'button', onclick: () => $('dialog').close() }, 'Abbrechen'),
      el('button', { class: 'knopf haupt', type: 'submit' }, neu ? 'Einstellen' : 'Speichern')));
  fuelle();
  oeffne(form);
}

const frage = (titel, text, knopf, tun) => oeffne(el('div', { class: 'frage' }, el('h2', {}, titel), el('p', {}, text),
  el('div', { class: 'aktionen' }, el('button', { class: 'knopf leise', type: 'button', onclick: () => $('dialog').close() }, 'Zurück'),
    el('button', { class: 'knopf gefahr', type: 'button', onclick: () => versuche(async () => { await tun(); $('dialog').close(); }) }, knopf))));

const entfernenDialog = a => frage(`${voll(a)} entfernen?`, 'Das Büro wird geräumt. Offene Aufträge gehen zurück an das Team.', 'Entfernen', () => anfrage(`/api/agents/${a.id}`, 'DELETE'));

function oeffne(inhalt) { $('dialog').replaceChildren(inhalt); $('dialog').showModal(); }
$('dialog').addEventListener('click', e => { if (e.target === $('dialog')) $('dialog').close(); });

// ---------------------------------------------------------------- Kosten und Konto
const tagname = (tag, lang) => new Date(`${tag}T12:00`).toLocaleDateString('de-DE', lang ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'numeric' });
const rangliste = (titel, zeilen, name) => { const max = Math.max(...zeilen.map(x => x.betrag));
  return zeilen.length > 0 && el('section', { class: 'rang' }, el('h3', {}, titel), el('ul', {}, zeilen.map(x => { const b = el('i'); b.style.setProperty('--b', `${Math.max(1, x.betrag / max * 100)}%`); return el('li', {}, el('span', {}, name(x)), el('strong', {}, dollar(x.betrag)), b); }))); };
const kostenDialog = () => versuche(async () => {
  const b = await anfrage('/api/kosten'), { verbraucht, limit } = z.kosten, max = Math.max(...b.tage.map(t => t.betrag)), summe = b.tage.reduce((n, t) => n + t.betrag, 0);
  const ablesen = el('p', { class: 'ablesen', 'aria-live': 'polite' }), ruhe = () => ablesen.replaceChildren(`Letzte 30 Tage: ${dollar(summe)}`);
  const saeulen = b.tage.map(t => { const e = el('button', { type: 'button', 'aria-label': `${tagname(t.tag, true)}: ${dollar(t.betrag)}` }, el('i')), an = () => ablesen.replaceChildren(el('strong', {}, dollar(t.betrag)), ` am ${tagname(t.tag, true)}`);
    e.style.setProperty('--h', `${max ? t.betrag / max * 100 : 0}%`); e.addEventListener('pointerenter', an); e.addEventListener('focus', an); e.addEventListener('pointerleave', ruhe); e.addEventListener('blur', ruhe); return e; });
  ruhe();
  oeffne(el('div', { class: 'kostenblatt' }, el('h2', {}, 'Kosten'),
    el('p', { class: 'grosszahl' }, el('strong', {}, dollar(verbraucht)), ` von ${dollar(limit)} in diesem Monat`),
    el('p', { class: 'von' }, verbraucht >= limit ? 'Das Limit ist erreicht. Aufträge warten bis zum nächsten Monat.' : `Noch ${dollar(limit - verbraucht)}, danach warten Aufträge bis zum nächsten Monat.${z.testbetrieb ? ' Die Beträge sind Beispiele.' : ''}`),
    max > 0 ? [el('figure', {}, ablesen, el('div', { class: 'saeulen' }, saeulen), el('figcaption', {}, el('span', {}, tagname(b.tage[0].tag)), el('span', {}, 'Heute'))),
      el('div', { class: 'raenge' }, rangliste('Nach Auftraggeber', b.personen, x => x.name), rangliste('Nach Agent', b.agents, x => x.name), rangliste('Teuerste Aufträge', b.auftraege, x => `#${x.id} ${x.titel}`))]
      : el('p', { class: 'leer' }, 'Bisher sind keine Kosten angefallen. Was ihr selbst in eigenen Claude-Sitzungen erledigt, zählt hier nicht mit.'),
    el('div', { class: 'aktionen' }, schliessen())));
});
$('kosten').addEventListener('click', kostenDialog);

function kontoDialog() {
  const alt = el('input', { type: 'password', autocomplete: 'current-password', required: true }), neu = el('input', { type: 'password', autocomplete: 'new-password', minlength: 10, required: true }), partner = z.chefs.find(c => c.rolle === 'partner');
  const einladung = el('div', { class: 'einladung' });
  oeffne(el('div', { class: 'konto' }, el('h2', {}, 'Dein Konto'), el('p', { class: 'von' }, `${z.ich.name}, ${z.ich.rolle === 'inhaber' ? 'Inhaber' : 'Partner'}. Anmeldename: ${z.ich.name}`),
    el('form', { onsubmit: e => { e.preventDefault(); versuche(async () => { await anfrage('/api/passwort', 'POST', { alt: alt.value, neu: neu.value }); $('dialog').close(); melde('Passwort geändert. Andere Geräte sind abgemeldet.'); }); } },
      el('h3', {}, 'Passwort ändern'), el('input', { type: 'text', autocomplete: 'username', value: z.ich.name, hidden: true, tabindex: -1 }), el('div', { class: 'felder' }, el('label', { class: 'feld' }, 'Bisheriges Passwort', alt), el('label', { class: 'feld' }, 'Neues Passwort (mindestens 10 Zeichen)', neu)), el('button', { class: 'knopf', type: 'submit' }, 'Passwort speichern')),
    z.ich.rolle === 'inhaber' && el('section', {}, el('h3', {}, `${partner?.name ?? 'Partner'} einladen`), el('p', { class: 'von' }, 'Der Code gilt einmal und sieben Tage. Damit setzt dein Partner sein eigenes Passwort, das bisherige gilt dann nicht mehr.'), einladung,
      el('button', { class: 'knopf', type: 'button', onclick: () => versuche(async () => { const { code } = await anfrage('/api/einladung', 'POST', {}); einladung.replaceChildren(el('code', {}, code), el('button', { class: 'knopf', type: 'button', onclick: () => kopiere(code, 'Code kopiert.') }, 'Kopieren')); }) }, 'Einladungscode erstellen')),
    el('div', { class: 'aktionen' }, el('button', { class: 'knopf', type: 'button', onclick: () => abmelden() }, 'Abmelden'), schliessen())));
}
$('konto').addEventListener('click', kontoDialog);

// ---------------------------------------------------------------- Leiste
/** Im Tab-Titel steht, wie viele Aufträge auf den Inhaber warten. */
function zeigeTitel() {
  const n = z.ich.rolle === 'inhaber' ? z.auftraege.filter(g => g.freigabe === 'offen' || g.unbestaetigt || (z.hinweis && g.frei)).length : 0;
  document.title = n ? `(${n}) Unser Büro` : 'Unser Büro';
  const b = z.ich.rolle === 'inhaber' ? z.auftraege.filter(g => g.unbestaetigt).length : 0;
  $('hinweis').replaceChildren(...(b ? [`${b === 1 ? 'Ein Auftrag wartet' : `${b} Aufträge warten`} auf deine Bestätigung.`, el('button', { class: 'knopf haupt', type: 'button', onclick: () => { if (gewaehlt != null) waehle(null); document.body.querySelector('.unten [data-ziel=seite]')?.click(); zeigeReiter('einsicht'); } }, 'Ansehen')] : [z.hinweis]));
}
const kosten = {};
function zeigeKosten() {
  if (!kosten.linie) $('kosten').append(kosten.text = el('span'), kosten.linie = faden('Monatsverbrauch'));
  kosten.text.replaceChildren(el('strong', {}, dollar(z.kosten.verbraucht)), ` von ${dollar(z.kosten.limit)}`);
  kosten.linie.stelle(Math.min(100, (z.kosten.verbraucht / z.kosten.limit) * 100));
}
function zeigeBetrieb() {
  $('testhinweis').hidden = !z.testbetrieb;
  $('hinweis').hidden = !z.hinweis;

  zeigeTitel();
}
function zeigeNotaus(von) {
  document.body.classList.toggle('gestoppt', z.notaus);
  $('stopp').hidden = !z.notaus;
  $('stopp').textContent = `Alles angehalten${von ? ` durch ${von}` : ''}. ${z.ich.rolle === 'inhaber' ? 'Du kannst das Büro wieder freigeben.' : 'Nur der Inhaber kann das Büro wieder freigeben.'}`;
  $('notaus').textContent = z.notaus ? 'Wieder freigeben' : 'Not-Aus';
  $('notaus').hidden = z.notaus && z.ich.rolle !== 'inhaber';
  zeigeKopf();
}
$('notaus').addEventListener('click', () => versuche(() => anfrage('/api/notaus', 'POST', { aktiv: !z.notaus })));
const abmelden = () => versuche(async () => { await anfrage('/api/logout', 'POST', {}); location.replace('/login'); });
$('abmelden').addEventListener('click', abmelden);
$('r-chat').addEventListener('click', () => zeigeReiter('chat'));
$('r-einsicht').addEventListener('click', () => zeigeReiter('einsicht'));
const ansichtKnoepfe = () => document.querySelectorAll('.unten button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ziel === document.body.dataset.ansicht)));
document.querySelectorAll('.unten button').forEach(b => b.addEventListener('click', () => { document.body.dataset.ansicht = b.dataset.ziel; ansichtKnoepfe(); nachUnten(true); }));

// ---------------------------------------------------------------- Laden und Live-Strom
async function lade() {
  z = await anfrage('/api/zustand');
  setzeOptionen(z.optionen);
  agents = new Map(z.agents.map(a => [a.id, a]));
  raeume.clear();
  $('leitung').replaceChildren();
  $('team').replaceChildren(el('button', { class: 'raum frei', id: 'neu', type: 'button', onclick: einstellen },
    el('span', { class: 'pluszeichen', 'aria-hidden': 'true' }, '+'), el('b', {}, 'Agent einstellen')));
  zeigeChefs();
  z.agents.forEach(zeigeAgent);
  zeigeTafel(); zeigeEmpfaenger(); zeigeKosten(); zeigeBetrieb(); zeigeNotaus();
  extras ??= new Extras({ anfrage, versuche, melde, ich: z.ich, sende: (an, text) => anfrage('/api/nachrichten', 'POST', { an, text, auftrag: false }) });
  extras.dinge(z.dinge); extras.todos(z.todos);
  $('nachrichten').replaceChildren();
  z.nachrichten.forEach(n => neueNachricht(n));
  zeigeReiter(reiter); zeige3d();
  if (szene) queueMicrotask(() => szene.raumStand(z.raum));
}

function verbinde() {
  const strom = new EventSource('/api/strom');
  let unterbrochen = false;
  const auf = (typ, tun) => strom.addEventListener(typ, e => tun(JSON.parse(e.data)));
  strom.onopen = () => { $('verbindung').hidden = true; if (unterbrochen) { unterbrochen = false; versuche(lade); } };
  strom.onerror = () => {
    unterbrochen = true;
    $('verbindung').hidden = false;
    if (strom.readyState === EventSource.CLOSED) setTimeout(() => anfrage('/api/zustand').then(() => { lade(); verbinde(); }, () => verbinde()), 3000);
  };
  auf('agent', a => {
    const neu = !agents.has(a.id), alt = agents.get(a.id);
    agents.set(a.id, a);
    zeigeAgent(a); zeigeTafel(); zeigeKopf();
    if (neu || voll(alt) !== voll(a) || alt.rolle !== a.rolle) zeigeEmpfaenger();
    if (reiter === 'einsicht' && (a.id === auswahl().id || auswahl().leitung)) zeigeEinsicht();
  });
  auf('agent_weg', ({ id }) => {
    agents.delete(id); raeume.get(id)?.remove(); raeume.delete(id);
    if (gewaehlt === id) waehle(null);
    zeigeEmpfaenger(); zeigeTafel(); zeige3d();
  });
  auf('verlauf', v => { if (v.agent_id === auswahl().id) { verlauf = [v, ...verlauf].slice(0, 40); if (reiter === 'einsicht') zeigeEinsicht(); } });
  auf('nachricht', n => { neueNachricht(n, true); const k = `${n.von_typ === 'konto' ? 'c' : 'a'}${n.von_id}`, l = leitung(); if (n.an_id != null) szene?.puls(k, `a${n.an_id}`); else if (n.von_id !== l.id) szene?.puls(k, `a${l.id}`); szene?.sage(k, n.text); if (n.von_typ === 'agent' && n.an_id == null) extras.sprache.sprich(n.von_id, n.text); });
  auf('dinge', d => { z.dinge = d; extras.dinge(d); });
  auf('todos', l => { z.todos = l; extras.todos(l); });
  auf('raum', d => { z.raum = [...z.raum.filter(x => x.id !== d.id), ...(d.weg ? [] : [d])]; szene?.raum(d); });
  auf('chefs', c => { z.chefs = c; zeigeChefs(); });
  auf('betrieb', b => { z.hinweis = b.hinweis; zeigeBetrieb(); });
  auf('sitzungen', l => { z.sitzungen = l; zeige3d(); if (reiter === 'einsicht' && auswahl().leitung) zeigeEinsicht(); });
  auf('auftraege', a => { z.auftraege = a; extras.buecher(); zeige3d(); zeigeTitel(); if (reiter === 'einsicht' && auswahl().leitung) zeigeEinsicht(); });
  auf('kosten', k => { z.kosten = k; zeigeKosten(); });
  auf('notaus', n => { z.notaus = n.aktiv; zeigeNotaus(n.von); zeige3d(); });
}

$('vorlagen').innerHTML = VORLAGEN;
ansichtKnoepfe();
versuche(async () => { await lade(); verbinde(); let art = '3d'; try { art = localStorage.getItem('buero-ansicht') ?? art; } catch { /* egal */ } ansicht(art); });
setTimeout(() => document.body.classList.remove('eintritt'), 2200);
