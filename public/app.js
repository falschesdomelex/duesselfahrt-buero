import { setzeOptionen, kopfbild, ganzesBild, bilddatei } from './figur.js';
import { VORLAGEN, agentRaum, chefRaum, leitungRaum } from './raum.js';
import { Punkte, punkt, welle, wellenhoehe, ausZeichnung } from './punkte.js';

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
const feld = new Punkte($('feld'), { anzahl: 3000, groesse: 1.7 });
const lichter = new Map();
if (feld.ok) {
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
    p.wolke = new Punkte(leinwand, { anzahl: N_KOPF, groesse: 1.3, streu: 22 });
    if (p.wolke.ok) p.wolke.zu(punkt(N_KOPF), { dauer: 0.01 });
  }
  if (!p.wolke.ok || ruhig) { p.gesicht.innerHTML = kopfbild(a.aussehen); return; }
  const bild = new Image(288, 288);
  bild.onload = () => {
    if (p.stand !== stand) return;
    const f = ausZeichnung(N_KOPF, 288, 288, g => { g.beginPath(); g.arc(144, 144, 143, 0, 7); g.clip(); g.drawImage(bild, 0, 0, 288, 288); }, { kanten: 1.2, flaeche: 0.3, hell: 1 });
    for (let i = 0; i < N_KOPF * 3; i++) f.p[i] *= 100 / 288;
    p.wolke.pause = false;
    p.wolke.zu(f, { dauer: 0.9 });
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
/** Aufträge mit ihren Teilaufgaben: wer macht was, worauf wird gewartet, was ist fertig. */
function auftragsBild(g) {
  const fertig = g.aufgaben.filter(x => x.status === 'fertig').length;
  const linie = faden(`Fortschritt von Auftrag ${g.id}`);
  linie.stelle(!g.aktiv ? 100 : g.aufgaben.length ? Math.min(94, 12 + 76 * fertig / g.aufgaben.length) : 5);
  return el('li', { class: g.aktiv ? 'auftrag laeuft' : 'auftrag', 'data-stand': g.freigabe || g.status },
    el('p', { class: 'kopfzeile' }, el('b', {}, `#${g.id}`), el('span', {}, g.titel)),
    el('p', { class: 'von' }, `${g.stand}. Von ${g.von}${g.kosten ? `, bisher ${dollar(g.kosten)}` : ''}`),
    g.aktiv && linie,
    g.aufgaben.length > 0 && el('ul', { class: 'aufgaben' }, g.aufgaben.map(x => {
      const wer = agents.get(x.agent);
      return el('li', { 'data-status': x.status }, el('span', { class: 'punkt', 'aria-hidden': 'true' }),
        el('span', {}, x.titel, el('small', {}, [wer ? voll(wer) : 'Nicht zugeteilt', { offen: x.warum.replace(/^Wartet/, 'wartet') || 'als Nächstes', laeuft: 'arbeitet daran', fertig: 'fertig', fehler: 'nicht fertig geworden' }[x.status]].join(', '))));
    })),
    el('div', { class: 'aktionen' },
      g.ergebnis && el('button', { class: g.freigabe === 'offen' ? 'knopf haupt' : 'knopf', type: 'button', onclick: () => ergebnisDialog(g.id) }, 'Ergebnis ansehen'),
      g.aktiv && el('button', { class: 'knopf leise', type: 'button', onclick: () => frage(`Auftrag #${g.id} abbrechen?`, 'Alle Aufgaben dazu werden beendet. Vom bisherigen Ergebnis wird nichts übernommen.', 'Auftrag abbrechen', () => anfrage(`/api/auftraege/${g.id}/abbruch`, 'POST', {})) }, 'Abbrechen')));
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
    ziel.replaceChildren(...[z.auftraege.length > 0 && el('section', {}, el('h3', {}, 'Aufträge'), el('ul', { class: 'auftraege' }, z.auftraege.map(auftragsBild))),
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
      a.warteschlange.length > 0 && el('section', {}, el('h3', {}, 'Als Nächstes'), el('ul', { class: 'liste' }, a.warteschlange.map(w => el('li', {}, `#${w.id} ${w.titel}`, el('small', {}, ` ${w.warum || `von ${w.von}`}`))))),
      el('section', {}, el('h3', {}, 'Verlauf'), verlauf.length ? el('ul', { class: 'verlauf' }, verlauf.map(v => el('li', { class: v.art }, el('time', {}, uhrzeit(v.zeit)), v.text))) : el('p', { class: 'leer' }, 'Noch keine Einträge')),
      el('div', { class: 'aktionen' },
        el('button', { class: 'knopf haupt', type: 'button', onclick: () => { $('an').value = a.id; zeigeReiter('chat'); $('text').focus(); } }, 'Schreiben'),
        el('button', { class: 'knopf', type: 'button', onclick: () => aussehenDialog({ agent: a }) }, 'Bearbeiten'),
        !z.testbetrieb && a.status === 'arbeitet' && el('button', { class: 'knopf', type: 'button', onclick: () => a.auftrag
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
  if (id != null) document.body.dataset.ansicht = 'seite', ansichtKnoepfe();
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
  const rolle = el('input', { maxlength: 30, required: true, list: 'rollen', value: stand.rolle ?? '' });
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
      if (neu) { const { id } = await anfrage('/api/agents', 'POST', { ...daten, herkunft: herkunftId }); $('dialog').close(); setTimeout(() => raeume.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200); return; }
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

// ---------------------------------------------------------------- Leiste
const kosten = {};
function zeigeKosten() {
  if (!kosten.linie) $('kosten').append(kosten.text = el('span'), kosten.linie = faden('Monatsverbrauch'));
  kosten.text.replaceChildren(el('strong', {}, dollar(z.kosten.verbraucht)), ` von ${dollar(z.kosten.limit)}`);
  kosten.linie.stelle(Math.min(100, (z.kosten.verbraucht / z.kosten.limit) * 100));
}
function zeigeBetrieb() {
  $('testhinweis').hidden = !z.testbetrieb;
  $('hinweis').hidden = !z.hinweis;
  $('hinweis').textContent = z.hinweis;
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
$('abmelden').addEventListener('click', () => versuche(async () => { await anfrage('/api/logout', 'POST', {}); location.replace('/login'); }));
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
  $('team').replaceChildren(el('button', { class: 'raum frei', id: 'neu', type: 'button', onclick: () => versuche(async () => aussehenDialog({ neu: { ...await anfrage('/api/vorschlag', 'POST', {}), rolle: '' } })) },
    el('span', { class: 'pluszeichen', 'aria-hidden': 'true' }, '+'), el('b', {}, 'Agent einstellen')));
  zeigeChefs();
  z.agents.forEach(zeigeAgent);
  zeigeTafel(); zeigeEmpfaenger(); zeigeKosten(); zeigeBetrieb(); zeigeNotaus();
  $('nachrichten').replaceChildren();
  z.nachrichten.forEach(n => neueNachricht(n));
  zeigeReiter(reiter);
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
    zeigeEmpfaenger(); zeigeTafel();
  });
  auf('verlauf', v => { if (v.agent_id === auswahl().id) { verlauf = [v, ...verlauf].slice(0, 40); if (reiter === 'einsicht') zeigeEinsicht(); } });
  auf('nachricht', n => neueNachricht(n, true));
  auf('chefs', c => { z.chefs = c; zeigeChefs(); });
  auf('betrieb', b => { z.hinweis = b.hinweis; zeigeBetrieb(); });
  auf('auftraege', a => { z.auftraege = a; if (reiter === 'einsicht' && auswahl().leitung) zeigeEinsicht(); });
  auf('kosten', k => { z.kosten = k; zeigeKosten(); });
  auf('notaus', n => { z.notaus = n.aktiv; zeigeNotaus(n.von); });
}

$('vorlagen').innerHTML = VORLAGEN;
ansichtKnoepfe();
versuche(async () => { await lade(); verbinde(); });
setTimeout(() => document.body.classList.remove('eintritt'), 2200);
