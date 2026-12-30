// Echter Betrieb gegen eine nachgestellte Werkstatt, dazu Kasse und Prüfregeln des Vermittlungsdienstes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { hashPasswort } from '../server/auth.ts';
import { zufallsAussehen } from '../server/aussehen.ts';
import { Speicher } from '../server/speicher.ts';
import { Echtbetrieb, ersteBesetzung } from '../server/echt.ts';
import { erstelleApp } from '../server/app.ts';
import { erstelleVermittler, Kasse, kostenVon, verboten } from '../werkstatt/vermittler.ts';
import { zerlege } from '../werkstatt/archiv.ts';
import { pfadImSpiel, Sperren } from '../werkstatt/sperren.ts';
import { pruefeAntwort, type Plan } from '../werkstatt/anweisungen.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buero-'));
const sockel = process.platform === 'win32' ? `\\\\.\\pipe\\buero-test-${process.pid}` : path.join(tmp, 'w.sock');

// ---- nachgestellte Werkstatt
const w = { notaus: false, schluessel: true, laufend: [] as number[], anfragen: [] as any[], nr: 0, strom: null as http.ServerResponse | null };
const kosten = () => ({ monat: '2026-12', verbraucht: 0.5, limit: 20 });
const stand = () => ({ start: 'a', notaus: w.notaus, schluessel: w.schluessel, kosten: kosten(), laufend: w.laufend });
const melde = (e: object) => w.strom!.write(JSON.stringify({ nr: ++w.nr, start: 'a', ...e }) + '\n');
const ende = (id: number, e: object) => { w.laufend = w.laufend.filter(x => x !== id); melde({ typ: 'ende', auftrag: id, ergebnis: null, ...e }); };
const falsch = http.createServer(async (req, res) => {
  if (req.url!.startsWith('/strom')) { w.strom = res; res.write(JSON.stringify({ typ: 'stand', ...stand() }) + '\n'); return; }
  let t = ''; for await (const x of req) t += x;
  const d = t ? JSON.parse(t) : {};
  let a: any = { ok: true }, code = 200;
  if (req.url === '/stand') a = stand();
  else {
    w.anfragen.push({ weg: req.url, d });
    if (req.url === '/auftrag') { w.laufend.push(d.id); code = 202; }
    if (req.url === '/abbruch') ende(d.id, { ok: false, grund: d.neu ? 'neustart' : 'abbruch-chef', text: '' });
    if (req.url === '/nachricht') code = 202;
    if (req.url === '/notaus') w.notaus = d.aktiv;
  }
  res.writeHead(code); res.end(JSON.stringify(a));
});

const s = new Speicher(':memory:');
for (const r of ['inhaber', 'partner'] as const) s.kontoSetzen({ login: r, name: r === 'inhaber' ? 'Alex' : 'Kim', rolle: r, passwort: hashPasswort('nur-fuer-tests'), totp: null, test: true, aussehen: zufallsAussehen() });
ersteBesetzung(s);
let app: ReturnType<typeof erstelleApp>, basis = '';
const cookie = Object.fromEntries((['inhaber', 'partner'] as const).map(r => [r, `buero=${s.sitzungNeu(s.kontoLogin(r)!.id, 60_000)}`]));
const ruf = (wer: 'inhaber' | 'partner', weg: string, methode = 'GET', d?: unknown) => fetch(basis + weg, {
  method: methode, headers: { origin: basis, cookie: cookie[wer], ...(d !== undefined && { 'content-type': 'application/json' }) }, body: d === undefined ? undefined : JSON.stringify(d),
});
const bis = async (was: () => unknown) => { for (let i = 0; i < 150; i++) { if (was()) return; await new Promise(f => setTimeout(f, 20)); } assert.fail(`Zeit abgelaufen: ${was}`); };

before(async () => {
  await new Promise<void>(f => falsch.listen(sockel, f));
  app = erstelleApp({ speicher: s, oeffentlich: tmp, lokal: true, betrieb: (sp, aus) => new Echtbetrieb(sp, aus, sockel) });
  await new Promise<void>(f => app.server.listen(0, '127.0.0.1', f));
  basis = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  await bis(() => s.wert('kosten', '0') !== '0');
});
after(async () => { await app.beenden(); w.strom?.end(); falsch.close(); falsch.closeAllConnections(); s.schliessen(); fs.rmSync(tmp, { recursive: true, force: true }); });

/** Wartet auf den nächsten Lauf dieser Art und gibt zurück, was die Werkstatt dazu bekommen hat. */
const lauf = async (art: string) => {
  let x: any;
  await bis(() => (x = w.anfragen.find(a => a.weg === '/auftrag' && a.d.art === art && !a.gesehen)));
  x.gesehen = true;
  return x.d;
};
const erg = (...pfade: string[]) => ({ zweig: 'z', dateien: pfade.map(pfad => ({ art: 'geändert', pfad })), diff: pfade.map(p => ['@', p]), gekuerzt: false });
const gut = (id: number, d: object = {}) => ende(id, { ok: true, grund: 'success', text: 'Erledigt.', ...d });
const auftrag = async (text: string, an?: number, wer: 'inhaber' | 'partner' = 'inhaber') => {
  await ruf(wer, '/api/nachrichten', 'POST', { text, auftrag: true, ...(an && { an }) });
  return s.uebersicht()[0].id;
};
const team = () => s.agents().filter(a => !a.leitung);
const zustand = async () => await (await ruf('partner', '/api/zustand')).json() as any;
const ruhe = async () => { await bis(() => !s.laufende().length && !s.wartende().length && !w.laufend.length); w.anfragen.length = 0; };

test('Auftrag direkt an einen Agent: live, Prüfung, Freigabe nur durch den Inhaber', async () => {
  const wer = team()[0], ich = () => s.agent(wer.id)!;
  const g = await auftrag('Hupe lauter machen', wer.id, 'partner');
  // Vom Partner: Erst nach der Bestätigung des Inhabers geht es los, dann aber ohne weiteres Zutun.
  await bis(() => s.kinder(g).some(x => /Bestätigung von Alex/.test(x.warum)));
  assert.equal(w.anfragen.length, 0); assert.equal((await zustand()).auftraege.find((x: any) => x.id === g).stand, 'Wartet auf Bestätigung');
  assert.equal((await ruf('partner', `/api/auftraege/${g}/selbst`, 'POST', { aktion: 'bestaetige' })).status, 403);
  assert.equal((await ruf('inhaber', `/api/auftraege/${g}/selbst`, 'POST', { aktion: 'bestaetige' })).status, 200);
  const start = await lauf('arbeit'), id = start.id;
  assert.equal(start.von, 'Kim'); assert.equal(start.chefs, 'Alex (Inhaber) und Kim (Partner)'); assert.equal(start.gruppe, g); assert.notEqual(id, g);
  melde({ typ: 'werkzeug', auftrag: id, name: 'Read', datei: 'src/audio.js', was: '' });
  await bis(() => ich().schritt_nr === 1 && ich().datei === 'src/audio.js');
  melde({ typ: 'diff', auftrag: id, datei: 'src/audio.js', zeilen: [['+', 'lauter']] });
  melde({ typ: 'werkzeug', auftrag: id, name: 'Edit', datei: 'src/audio.js', was: '' });
  await bis(() => ich().schritt_nr === 2 && ich().diff.length === 2);

  // Nachricht während der Arbeit geht in den laufenden Auftrag, die Antwort in den Chat.
  await ruf('inhaber', '/api/nachrichten', 'POST', { text: 'Wie weit bist du?', an: wer.id, auftrag: false });
  await bis(() => w.anfragen.some(a => a.weg === '/nachricht'));
  melde({ typ: 'angekommen', auftrag: id }); melde({ typ: 'text', auftrag: id, text: 'Fast fertig.' });
  await bis(() => s.nachrichten().some(n => n.text === 'Fast fertig.'));

  gut(id, { ergebnis: erg('src/audio.js'), betrag: 0.3 });
  await bis(() => ich().status === 'fertig');
  assert.equal(s.auftrag(g)!.freigabe, ''); // erst prüft der Teamleiter
  const p = await lauf('pruefung');
  assert.equal(p.agent.leitung, true); assert.match(p.text, new RegExp(`Aufgabe ${id}`));
  gut(p.id, { ergebnis: { ...erg('src/audio.js'), bau: '' }, daten: { ok: true, bericht: 'Die Hupe ist lauter.', nacharbeit: [] }, betrag: 0.1 });
  await bis(() => s.auftrag(g)!.freigabe === 'offen');
  assert.ok(Math.abs(s.auftrag(g)!.kosten - 0.4) < 1e-9);
  const e = await (await ruf('partner', `/api/auftraege/${g}`)).json() as any;
  assert.deepEqual(e.pruefung, { ok: true, bericht: 'Die Hupe ist lauter.' });
  assert.equal((await zustand()).agents.find((a: any) => a.id === wer.id).auftrag.id, g);

  assert.equal((await ruf('partner', `/api/auftraege/${g}/freigabe`, 'POST', { ja: true })).status, 403);
  assert.ok(!w.anfragen.some(a => a.weg === '/uebernehmen'));
  assert.equal((await ruf('inhaber', `/api/auftraege/${g}/freigabe`, 'POST', { ja: true })).status, 200);
  assert.deepEqual(w.anfragen.at(-1), { weg: '/uebernehmen', d: { id: g, wer: 'Alex' } });
  assert.equal((await ruf('inhaber', `/api/auftraege/${g}/freigabe`, 'POST', { ja: true })).status, 409);
  await ruhe();
});

test('Teamleiter teilt auf: gleichzeitig, der Reihe nach und nie zwei an derselben Datei', async () => {
  const [a, b, c] = team();
  const g = await auftrag('Menü und Himmel überarbeiten');
  const p = await lauf('plan');
  assert.match(p.text, new RegExp(`Person ${a.id}: `));
  gut(p.id, { daten: { antwort: 'Wir teilen das auf.', aufgaben: [
    { person: a.id, titel: 'Menü', beschreibung: 'Menü bauen', dateien: ['src/menu.js'], nach: [] },
    { person: b.id, titel: 'Himmel', beschreibung: 'Himmel malen', dateien: ['src/sky.js'], nach: [] },
    { person: c.id, titel: 'Testen', beschreibung: 'Beides testen', dateien: [], nach: [1, 2] },
  ] } });
  const eins = await lauf('arbeit'), zwei = await lauf('arbeit');
  assert.deepEqual(new Set([eins.dateien[0], zwei.dateien[0]]), new Set(['src/menu.js', 'src/sky.js']));
  assert.equal(s.laufende().filter(x => x.art === 'arbeit').length, 2);

  // Ein zweiter Auftrag braucht den Himmel auch und muss warten, obwohl jemand frei wäre.
  const g2 = await auftrag('Himmel röter');
  const p2 = await lauf('plan');
  gut(p2.id, { daten: { antwort: 'Mache ich.', aufgaben: [{ person: c.id, titel: 'Röter', beschreibung: 'Rot', dateien: ['src/sky.js'], nach: [] }] } });
  await bis(() => /Wartet auf src\/sky\.js/.test(s.kinder(g2, 'arbeit')[0]?.warum ?? ''));
  const sicht = (await zustand()).auftraege;
  assert.deepEqual(sicht.map((x: any) => x.id).slice(0, 2), [g2, g]);
  assert.equal(sicht[1].aufgaben.length, 3); assert.match(sicht[1].aufgaben[2].warum, /Wartet auf „Menü“/);

  gut(eins.id, { ergebnis: erg(eins.dateien[0]) }); gut(zwei.id, { ergebnis: erg(zwei.dateien[0]) });
  const drei = await lauf('arbeit');
  assert.equal(drei.gruppe, g); // der Himmel bleibt gesperrt, bis über Auftrag 1 entschieden ist
  gut(drei.id);
  const pr = await lauf('pruefung');
  gut(pr.id, { ergebnis: { ...erg('src/menu.js', 'src/sky.js'), bau: '' }, daten: { ok: true, bericht: 'Passt.', nacharbeit: [] } });
  await bis(() => s.auftrag(g)!.freigabe === 'offen');
  await bis(() => s.kinder(g2, 'arbeit')[0].warum.includes(`Auftrag #${g}`));
  await ruf('inhaber', `/api/auftraege/${g}/freigabe`, 'POST', { ja: false });
  const vier = await lauf('arbeit');
  assert.equal(vier.gruppe, g2);
  gut(vier.id); // ohne Änderung: keine Prüfung, keine Freigabe
  await bis(() => s.auftrag(g2)!.status === 'fertig');
  assert.equal(s.auftrag(g2)!.freigabe, '');
  await ruhe();
});

test('Rückfrage an den Teamleiter und Gespräch mit ihm', async () => {
  const wer = team()[1];
  await auftrag('Straßenschilder', wer.id);
  const x = await lauf('arbeit');
  melde({ typ: 'frage', auftrag: x.id, frage: 7, text: 'Blau oder gelb?' });
  const f = await lauf('gespraech');
  assert.equal(f.agent.leitung, true); assert.match(f.text, /Blau oder gelb/);
  gut(f.id, { text: 'Gelb, wie in der Stadt.' });
  await bis(() => w.anfragen.some(a => a.weg === '/antwort'));
  assert.deepEqual(w.anfragen.find(a => a.weg === '/antwort').d, { id: x.id, frage: 7, text: 'Gelb, wie in der Stadt.' });
  const n = s.nachrichten().at(-1)!;
  assert.equal(n.an_id, wer.id); assert.equal(n.von_id, s.leitung().id);

  await ruf('partner', '/api/nachrichten', 'POST', { text: 'Wie läuft es?', auftrag: false });
  const c = await lauf('gespraech');
  assert.equal(c.von, 'Kim'); assert.match(c.text, /Straßenschilder/);
  gut(c.id, { text: 'Läuft gut.' });
  await bis(() => s.nachrichten().some(m => m.text === 'Läuft gut.' && m.von_id === s.leitung().id));
  gut(x.id); await ruhe();
});

test('Prüfung findet Mängel: einmal Nacharbeit, danach Freigabe mit Warnung', async () => {
  const wer = team()[0], g = await auftrag('Tacho', wer.id);
  const x = await lauf('arbeit'); gut(x.id, { ergebnis: erg('src/hud.js') });
  let p = await lauf('pruefung');
  // Der Teamleiter sagt „gut“, aber das Spiel lässt sich nicht bauen: Das zählt mehr.
  gut(p.id, { ergebnis: { ...erg('src/hud.js'), bau: 'Unexpected token' }, daten: { ok: true, bericht: 'Gut.', nacharbeit: [] } });
  const n = await lauf('arbeit');
  assert.match(n.text, /Unexpected token/); assert.equal(n.gruppe, g); assert.equal(s.auftrag(g)!.freigabe, '');
  gut(n.id, { ergebnis: erg('src/hud.js') });
  p = await lauf('pruefung');
  gut(p.id, { ergebnis: { ...erg('src/hud.js'), bau: 'Unexpected token' }, daten: { ok: false, bericht: 'Baut nicht.', nacharbeit: [{ aufgabe: n.id, was: 'x' }] } });
  await bis(() => s.auftrag(g)!.freigabe === 'offen');
  const e = JSON.parse(s.auftrag(g)!.ergebnis);
  assert.equal(e.pruefung.ok, false); assert.match(e.pruefung.bericht, /nicht bauen/);
  await ruf('inhaber', `/api/auftraege/${g}/freigabe`, 'POST', { ja: false });
  await ruhe();
});

test('Scheitert eine Aufgabe, hilft der Teamleiter einmal, dann ist Schluss', async () => {
  const wer = team()[0], g = await auftrag('Schwierig', wer.id);
  const x = await lauf('arbeit');
  ende(x.id, { ok: false, grund: 'error_max_turns', text: '' });
  const y = await lauf('arbeit');
  assert.equal(y.id, x.id); assert.match(y.text, /Hinweis vom Teamleiter/);
  ende(y.id, { ok: false, grund: 'error_max_budget_usd', text: '' });
  await bis(() => s.auftrag(g)!.status === 'fehler');
  assert.match(s.agent(wer.id)!.hinweis, /Budget/); assert.equal(s.auftrag(g)!.freigabe, '');
  await ruhe();
});

test('Fällt die Planung aus, geht der Auftrag trotzdem weiter und lässt sich abbrechen', async () => {
  const g = await auftrag('Ohne Plan');
  const p = await lauf('plan');
  ende(p.id, { ok: false, grund: 'error_max_turns', text: '' });
  const x = await lauf('arbeit');
  assert.equal(x.gruppe, g); assert.equal(x.text, 'Ohne Plan');
  assert.equal((await ruf('partner', `/api/auftraege/${g}/abbruch`, 'POST', {})).status, 200);
  await bis(() => s.auftrag(g)!.status === 'fehler' && !s.laufende().length);
  assert.equal((await ruf('partner', `/api/auftraege/${g}/abbruch`, 'POST', {})).status, 409);
  await ruhe();
});

test('Not-Aus erreicht die Werkstatt, danach beginnt alles neu', async () => {
  const wer = team()[2], g = await auftrag('Zweiter Auftrag', wer.id);
  const x = await lauf('arbeit');
  assert.equal((await ruf('partner', '/api/notaus', 'POST', { aktiv: true })).status, 200);
  assert.equal(w.notaus, true);
  ende(x.id, { ok: false, grund: 'notaus', text: '' });
  await bis(() => s.auftrag(x.id)!.status === 'offen' && s.agent(wer.id)!.status === 'wartet');
  assert.equal(s.auftrag(g)!.status, 'laeuft');
  assert.equal((await ruf('partner', '/api/notaus', 'POST', { aktiv: false })).status, 403);
  assert.equal(w.notaus, true);
  assert.equal((await ruf('inhaber', '/api/notaus', 'POST', { aktiv: false })).status, 200);
  const y = await lauf('arbeit');
  assert.equal(y.id, x.id);
  // Wer mitten in der Arbeit entfernt wird, gibt die Aufgabe an jemand anderen ab.
  assert.equal((await ruf('inhaber', `/api/agents/${wer.id}`, 'DELETE')).status, 200);
  await bis(() => !w.laufend.includes(x.id) || s.auftrag(x.id)!.agent_id !== wer.id);
  assert.notEqual(s.auftrag(x.id)!.agent_id, wer.id);
  await ruf('inhaber', `/api/auftraege/${g}/abbruch`, 'POST', {});
  await ruhe();
});

test('Fragen an einen Agent lassen dessen letzten Auftrag stehen', async () => {
  const wer = team()[0];
  await ruf('partner', '/api/nachrichten', 'POST', { text: 'Was machst du so?', an: wer.id, auftrag: false });
  const x = await lauf('gespraech');
  const z = await zustand();
  assert.equal(z.agents.find((a: any) => a.id === wer.id).auftrag, null); assert.equal(z.testbetrieb, false);
  gut(x.id, { text: 'Ich warte.' });
  await bis(() => s.nachrichten().some(n => n.text === 'Ich warte.'));
  assert.notEqual(s.agent(wer.id)!.status, 'arbeitet');
});

test('Dateisperren: alles oder nichts, belegt, veraltet, außerhalb', () => {
  const p = new Sperren();
  assert.equal(p.beginne(1, ['a.js', 'b.js']), null);
  assert.deepEqual(p.beginne(2, ['c.js', 'b.js']), { datei: 'b.js', von: 1 });
  assert.equal(p.beginne(2, ['c.js']), null);
  assert.deepEqual(p.nimm(2, '/arbeit/a.js'), { ok: false, grund: 'belegt', von: 1 });
  assert.deepEqual(p.nimm(2, 'src/../a.js'), { ok: false, grund: 'belegt', von: 1 });
  p.ende(1, ['a.js']);
  assert.deepEqual(p.nimm(2, 'a.js'), { ok: false, grund: 'veraltet' }); // Agent 2 hat noch die alte Fassung
  assert.deepEqual(p.nimm(2, 'b.js'), { ok: true });
  assert.equal(p.beginne(3, ['a.js']), null);
  assert.deepEqual(p.haelt(3), ['a.js']);
  for (const x of ['../x', '/etc/passwd', '/arbeit/../x', '', 5]) assert.equal(pfadImSpiel(x), null);
});

test('Pläne aus dem Container werden geprüft, doppelte Dateien der Reihe nach', () => {
  const putze = (t: unknown, n: number) => String(t).slice(0, n), x = { person: 1, titel: 'T', beschreibung: 'B', dateien: ['/arbeit/src/a.js', '../../etc/passwd'], nach: [2, 9] };
  const p = pruefeAntwort('plan', { antwort: 'Ja', aufgaben: [x, { ...x, dateien: ['src/a.js'], nach: [] }] }, putze) as Plan;
  assert.deepEqual(p.aufgaben.map(a => [a.dateien, a.nach]), [[['src/a.js'], []], [['src/a.js'], [1]]]);
  assert.equal(pruefeAntwort('plan', { antwort: 'Ja', aufgaben: [x, x, x, x] }, putze), null);
  assert.equal(pruefeAntwort('plan', { aufgaben: [] }, putze), null);
  assert.equal(pruefeAntwort('pruefung', { ok: 'ja', bericht: '', nacharbeit: [] }, putze), null);
});

test('Kasse: Reservierung, Limit, Not-Aus und Monatswechsel', () => {
  const pfad = path.join(tmp, 'kasse.json');
  let jetzt = new Date('2026-12-30T10:00:00Z');
  const k = new Kasse(pfad, 20, 4, () => jetzt);
  assert.equal(k.reservieren(3, 1), null);
  assert.equal(k.reservieren(4, 2), null);
  k.buchen(11, 3, 2, 1); k.buchen(2, 4, 0.5, 2); // Aufgabe 11 gehört zu Auftrag 1 und zählt dort mit
  assert.match(k.reservieren(2.5, 1)!, /diesen Auftrag/);
  for (let i = 3; i < 8; i++) { assert.equal(k.reservieren(3.4, i), null); k.buchen(i, 3.4, 3.4, i); }
  assert.match(k.reservieren(1, 9)!, /Monatslimit/);
  assert.equal(new Kasse(pfad, 20, 4, () => jetzt).stand().verbraucht, k.stand().verbraucht);
  jetzt = new Date('2027-01-01T00:00:01Z');
  assert.equal(k.stand().verbraucht, 0);
  k.notausSetzen(true);
  assert.match(k.reservieren(0.1, 9)!, /Not-Aus/);
  assert.equal(new Kasse(pfad, 20, 4, () => jetzt).notaus, true);
  fs.writeFileSync(pfad, 'kaputt');
  assert.throws(() => new Kasse(pfad, 20, 4));
});

test('Vermittler: Preise und gesperrte Wege ins Internet', async () => {
  const nah = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} statt ${b}`);
  nah(kostenVon('claude-opus-5-6', { input_tokens: 1e6, output_tokens: 1e6 }), 24);
  nah(kostenVon('claude-opus-5-6', { cache_read_input_tokens: 1e6, cache_creation_input_tokens: 2e6, cache_creation: { ephemeral_1h_input_tokens: 1e6 } }), 0.2 + 5 + 8);
  const gut = { model: 'claude-opus-5-6', messages: [{ role: 'user', content: 'x' }], tools: [{ name: 'Read' }] };
  assert.equal(verboten(gut), null);
  assert.ok(verboten({ ...gut, model: 'claude-fable-5-2' }));
  assert.ok(verboten({ ...gut, tools: [{ type: 'web_search_20260318', name: 'web_search' }] }));
  assert.ok(verboten({ ...gut, mcp_servers: [{ url: 'https://boese.example' }] }));
  assert.ok(verboten({ ...gut, messages: [{ role: 'user', content: [{ type: 'tool_result', content: [{ type: 'image', source: { type: 'url', url: 'https://boese.example' } }] }] }] }));

  let ziel = 0;
  const api = http.createServer((_q, r) => { ziel++; r.end('{}'); });
  await new Promise<void>(f => api.listen(0, '127.0.0.1', f));
  const v = erstelleVermittler({ kasse: new Kasse(path.join(tmp, 'k2.json'), 0.01, 4), schluessel: () => 'k', ziel: `http://127.0.0.1:${(api.address() as AddressInfo).port}`, gebucht() {} }, 1);
  await new Promise<void>(f => v.server.listen(0, '127.0.0.1', f));
  const b = `http://127.0.0.1:${(v.server.address() as AddressInfo).port}`;
  const r = await fetch(`${b}/v1/messages`, { method: 'POST', body: JSON.stringify({ ...gut, max_tokens: 32000 }) });
  assert.equal(r.status, 400); assert.match(await r.text(), /Monatslimit/);
  assert.equal((await fetch(`${b}/v1/files`)).status, 404);
  assert.equal(ziel, 0);
  v.abbrechen(); api.close(); api.closeAllConnections();
});

test('Diff wird nach Dateien zerlegt', () => {
  const roh = 'diff --git a/src/a.js b/src/a.js\nindex 1..2 100644\n--- a/src/a.js\n+++ b/src/a.js\n@@ -1,2 +1,2 @@\n x\n-alt\n+neu\ndiff --git a/b.webp b/b.webp\nBinary files a/b.webp and b/b.webp differ\n';
  assert.deepEqual(zerlege(roh).diff, [['@', 'src/a.js'], [' ', 'x'], ['-', 'alt'], ['+', 'neu'], ['@', 'b.webp'], [' ', '(Bild oder andere Binärdatei)']]);
});
