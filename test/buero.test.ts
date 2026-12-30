import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Anmeldesperre, hashPasswort, neuesTotpGeheimnis, pruefePasswort, pruefeTotp, totp } from '../server/auth.ts';
import { HERKUENFTE, OPTIONEN, pruefeAussehen, zufallsAussehen, zufallsName } from '../server/aussehen.ts';
import { Speicher } from '../server/speicher.ts';
import { Simulation, testdaten } from '../server/simulation.ts';
import { erstelleApp } from '../server/app.ts';

const folge = (saat = 1) => () => { saat = (saat * 48271) % 2147483647; return saat / 2147483647; };
const PW = 'nur-fuer-automatische-tests';
const geheimnis = neuesTotpGeheimnis();

const s = new Speicher(':memory:');
s.kontoSetzen({ login: 'inhaber', name: 'Inhaber', rolle: 'inhaber', passwort: hashPasswort(PW), totp: null, test: true, aussehen: zufallsAussehen() });
s.kontoSetzen({ login: 'partner', name: 'Partner', rolle: 'partner', passwort: hashPasswort(PW), totp: geheimnis, test: true, aussehen: zufallsAussehen() });
testdaten(s, folge(5));
const app = erstelleApp({ speicher: s, oeffentlich: path.resolve(import.meta.dirname, '..', 'public'), lokal: true, takt: 1e6 });
let basis = '';
before(async () => { await new Promise<void>(f => app.server.listen(0, '127.0.0.1', f)); basis = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`; });
after(async () => { await app.beenden(); s.schliessen(); });

const ruf = (weg: string, methode = 'GET', daten?: unknown, cookie = '', kopf: Record<string, string> = {}) => fetch(basis + weg, {
  method: methode, redirect: 'manual', headers: { origin: basis, cookie, ...(daten !== undefined && { 'content-type': 'application/json' }), ...kopf },
  body: daten === undefined ? undefined : JSON.stringify(daten),
});
async function anmelden(konto: 'inhaber' | 'partner') {
  const k = s.kontoLogin(konto)!;
  return s.sitzungNeu(k.id, 60_000);
}
const c = (t: string) => `buero=${t}`;

test('TOTP entspricht den Prüfwerten aus RFC 6238', () => {
  const g = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(totp(g, Math.floor(59 / 30), 8), '94287082');
  assert.equal(totp(g, Math.floor(1111111109 / 30), 8), '07081804');
  assert.equal(totp(g, Math.floor(20000000000 / 30), 8), '65353130');
});

test('Einmalcodes gelten nur einmal', () => {
  const jetzt = Date.now(), schritt = Math.floor(jetzt / 30000), code = totp(geheimnis, schritt);
  assert.equal(pruefeTotp(geheimnis, code, 0, jetzt), schritt);
  assert.equal(pruefeTotp(geheimnis, code, schritt, jetzt), null);
});

test('Passwörter und Anmeldesperre', () => {
  const h = hashPasswort('Grüße!');
  assert.ok(pruefePasswort('Grüße!', h));
  assert.ok(!pruefePasswort('Grüsse!', h));
  const sp = new Anmeldesperre();
  for (let i = 0; i < 4; i++) sp.fehlschlag('x', 1000);
  assert.equal(sp.wartezeit('x', 1000), 0);
  sp.fehlschlag('x', 1000);
  assert.equal(sp.wartezeit('x', 1000), 30);
});

test('Ohne Anmeldung ist nichts zu sehen', async () => {
  assert.equal((await ruf('/api/zustand')).status, 401);
  assert.equal((await ruf('/api/strom')).status, 401);
  for (const w of ['/', '/index.html', '/app.js']) assert.equal((await ruf(w)).headers.get('location'), '/login', w);
  assert.equal((await ruf('/login')).status, 200);
  for (const w of ['/stil.css', '/punkte.js', '/schrift.woff2']) assert.equal((await ruf(w)).status, 200, w);
  assert.equal((await ruf('/api/registrieren', 'POST', {})).status, 401);
});

test('Anmeldung mit Einmalcode, sicherem Cookie und Abmeldung', async () => {
  assert.equal((await ruf('/api/login', 'POST', { konto: 'partner', passwort: PW })).status, 401);
  assert.equal((await ruf('/api/login', 'POST', { konto: 'niemand', passwort: PW })).status, 401);
  const a = await ruf('/api/login', 'POST', { konto: 'Partner', passwort: PW, code: totp(geheimnis, Math.floor(Date.now() / 30000)) });
  assert.equal(a.status, 200);
  const roh = a.headers.get('set-cookie')!;
  assert.match(roh, /HttpOnly; SameSite=Strict/);
  const cookie = roh.split(';')[0];
  assert.equal((await ruf('/api/zustand', 'GET', undefined, cookie)).status, 200);
  await ruf('/api/logout', 'POST', {}, cookie);
  assert.equal((await ruf('/api/zustand', 'GET', undefined, cookie)).status, 401);
});

test('Fremde Seiten und fremde Hosts werden abgewiesen', async () => {
  const t = c(await anmelden('inhaber'));
  assert.equal((await ruf('/api/notaus', 'POST', { aktiv: true }, t, { origin: 'https://boese.example' })).status, 403);
  assert.equal((await ruf('/api/notaus', 'POST', undefined, t)).status, 415);
  const code = await new Promise(f => http.get(`${basis}/login`, { headers: { host: 'boese.example' } }, r => { r.resume(); f(r.statusCode); }));
  assert.equal(code, 421);
});

test('Dateien außerhalb der Webseite sind nicht erreichbar', async () => {
  const t = c(await anmelden('inhaber'));
  for (const w of ['/..%2fserver%2fstart.ts', '/%2e%2e/daten/testzugang.txt', '/..%5cpackage.json']) assert.equal((await ruf(w, 'GET', undefined, t)).status, 404, w);
});

test('Der Zustand enthält keine Geheimnisse', async () => {
  const roh = await (await ruf('/api/zustand', 'GET', undefined, c(await anmelden('partner')))).text();
  assert.ok(!roh.includes('scrypt$') && !roh.includes(geheimnis) && !/"(passwort|totp|token)"/.test(roh));
});

test('Rechte: Partner darf stoppen, aber nicht freigeben oder entfernen', async () => {
  const p = c(await anmelden('partner')), i = c(await anmelden('inhaber')), id = s.agents()[1].id;
  assert.equal((await ruf(`/api/agents/${id}`, 'DELETE', undefined, p)).status, 403);
  assert.equal((await ruf('/api/notaus', 'POST', { aktiv: true }, p)).status, 200);
  assert.equal((await ruf('/api/notaus', 'POST', { aktiv: false }, p)).status, 403);
  assert.equal((await ruf('/api/notaus', 'POST', { aktiv: false }, i)).status, 200);
  assert.equal((await ruf(`/api/agents/${s.leitung().id}`, 'DELETE', undefined, i)).status, 409);
});

test('Agents einstellen, ändern und entfernen; Aussehen bleibt gespeichert', async () => {
  const i = c(await anmelden('inhaber'));
  const v = await (await ruf('/api/vorschlag', 'POST', { herkunft: 'tuerkisch' }, i)).json() as any;
  assert.equal(v.herkunft, 'tuerkisch');
  const neu = await (await ruf('/api/agents', 'POST', { ...v, rolle: 'Grafik' }, i)).json() as any;
  assert.deepEqual(s.agent(neu.id)!.aussehen, v.aussehen);
  assert.equal((await ruf(`/api/agents/${neu.id}`, 'PATCH', { aussehen: { ...v.aussehen, haarfarbe: '"><script>' } }, i)).status, 400);
  assert.equal((await ruf(`/api/agents/${neu.id}`, 'PATCH', { aussehen: { ...v.aussehen, haarfarbe: 'violett' } }, i)).status, 200);
  assert.equal(s.agent(neu.id)!.aussehen.haarfarbe, 'violett');
  assert.equal((await ruf(`/api/agents/${neu.id}`, 'DELETE', undefined, i)).status, 200);
  assert.equal(s.agent(neu.id), null);
});

test('Aufträge tragen den Absender und gehen an eine passende Person', async () => {
  const p = c(await anmelden('partner'));
  await ruf('/api/nachrichten', 'POST', { text: 'Bitte die Hupe lauter machen', auftrag: true }, p);
  const a = s.aktive().at(-1)!;
  assert.equal(a.von, 'Partner');
  assert.equal(s.agent(a.agent_id!)!.rolle, 'Sound');
  assert.equal((await ruf('/api/nachrichten', 'POST', { text: '   ' }, p)).status, 400);
});

test('Es gibt je Rolle nur ein Konto', () => {
  s.kontoSetzen({ login: 'inhaber', name: 'Neu', rolle: 'inhaber', passwort: hashPasswort(PW), totp: null, test: true, aussehen: zufallsAussehen() });
  assert.equal(s.konten().length, 2);
});

test('Aussehen: Herkunft verschiebt Häufigkeiten, schließt aber nichts aus', () => {
  const z = folge(42);
  const dunkel = (h: string) => Array.from({ length: 3000 }, () => zufallsAussehen(h, z)).filter(a => ['schwarz', 'dunkelbraun'].includes(a.haarfarbe)).length / 3000;
  assert.ok(dunkel('tuerkisch') > 0.55 && dunkel('tuerkisch') < 0.85);
  assert.ok(dunkel('schwedisch') < 0.35 && dunkel('schwedisch') > 0.05);
  for (const h of HERKUENFTE) {
    assert.equal(h.haut.length, OPTIONEN.haut.length, h.id);
    assert.ok(h.haut.every(g => g > 0), h.id);
    for (let i = 0; i < 40; i++) assert.ok(pruefeAussehen(zufallsAussehen(h.id, z)));
  }
  const vergeben = new Set<string>();
  for (let i = 0; i < 60; i++) { const n = zufallsName(undefined, vergeben, z), v = `${n.vorname} ${n.nachname}`; assert.ok(!vergeben.has(v)); vergeben.add(v); }
});

test('Testbetrieb: nie zwei Agents an derselben Datei, Not-Aus hält alles an', () => {
  const db = new Speicher(':memory:'), z = folge(7);
  testdaten(db, z);
  const sim = new Simulation(db, { agent() {}, nachricht() {}, verlauf() {}, kosten() {} }, z);
  const gesehen = new Set<string>();
  let zeit = Date.now();
  for (let i = 0; i < 2500; i++) {
    sim.takt(zeit += 1000);
    const aktiv = db.agents().filter(a => !a.leitung && (a.status === 'arbeitet' || a.status === 'fehler'));
    assert.equal(new Set(aktiv.map(a => a.datei)).size, aktiv.length, `Sekunde ${i}`);
    db.agents().forEach(a => gesehen.add(a.status));
  }
  assert.deepEqual([...gesehen].sort(), ['arbeitet', 'fehler', 'fertig', 'wartet']);
  db.wertSetzen('notaus', '1');
  const vorher = JSON.stringify(db.agents());
  for (let i = 0; i < 200; i++) sim.takt(zeit += 1000);
  assert.equal(JSON.stringify(db.agents()), vorher);
  db.schliessen();
});
