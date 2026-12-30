// Was die beiden Chefs gemeinsam nutzen: To-do-Liste, Berichte, Fernseher, Licht, Bestätigen und kurze Antworten ohne KI.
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
import { youtube } from '../server/gemeinsam.ts';
// @ts-ignore
import { nummern } from '../pc/melden.mjs';
// @ts-ignore
import { plan, stelle } from '../public/ausflug.js';
import { erstelleApp } from '../server/app.ts';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buerog-')), wurzel = path.resolve(import.meta.dirname, '..');
const sockel = process.platform === 'win32' ? `\\\\.\\pipe\\buero-testg-${process.pid}` : path.join(tmp, 'w.sock');
const w = { schluessel: false, anfragen: [] as any[], strom: null as http.ServerResponse | null };
const stand = () => ({ start: 'a', notaus: false, schluessel: w.schluessel, kosten: { verbraucht: 0, limit: 20 }, laufend: [] });
const meldeStand = () => w.strom!.write(`${JSON.stringify({ typ: 'stand', ...stand() })}\n`);
const falsch = http.createServer(async (req, res) => {
  if (req.url!.startsWith('/strom')) { w.strom = res; meldeStand(); return; }
  let t = ''; for await (const x of req) t += x;
  if (req.url !== '/stand') w.anfragen.push({ weg: req.url, d: JSON.parse(t || '{}') });
  res.writeHead(req.url === '/auftrag' ? 202 : 200); res.end(JSON.stringify(req.url === '/stand' ? stand() : { ok: true }));
});
const s = new Speicher(':memory:');
for (const r of ['inhaber', 'partner'] as const) s.kontoSetzen({ login: r, name: r === 'inhaber' ? 'Alex' : 'Kim', rolle: r, passwort: hashPasswort('nur-fuer-tests'), totp: null, test: true, aussehen: zufallsAussehen() });
ersteBesetzung(s);
let app: ReturnType<typeof erstelleApp>, basis = '';
const cookie: Record<string, string> = Object.fromEntries((['inhaber', 'partner'] as const).map(r => [r, `buero=${s.sitzungNeu(s.kontoLogin(r)!.id, 60_000)}`]));
const ruf = (wer: string, weg: string, methode = 'GET', d?: unknown, kopf: Record<string, string> = {}) => fetch(basis + weg, {
  method: methode, redirect: 'manual', headers: { origin: basis, cookie: cookie[wer] ?? '', ...(d !== undefined && { 'content-type': 'application/json' }), ...kopf }, body: d === undefined ? undefined : JSON.stringify(d),
});
const selbst = async (wer: string, id: number, aktion: string, bericht?: string) => (await ruf(wer, `/api/auftraege/${id}/selbst`, 'POST', { aktion, bericht })).status;
const zustand = async (wer = 'inhaber') => await (await ruf(wer, '/api/zustand')).json() as any;
const bis = async (was: () => unknown) => { for (let i = 0; i < 200; i++) { if (await was()) return; await new Promise(f => setTimeout(f, 20)); } assert.fail(`Zeit abgelaufen: ${was}`); };
const auftrag = async (text: string) => { await ruf('partner', '/api/nachrichten', 'POST', { text, auftrag: true }); return s.uebersicht()[0].id; };
const finde = async (id: number, wer = 'inhaber') => (await zustand(wer)).auftraege.find((x: any) => x.id === id);

before(async () => {
  await new Promise<void>(f => falsch.listen(sockel, f));
  app = erstelleApp({ speicher: s, oeffentlich: path.join(wurzel, 'public'), lokal: true, betrieb: (x, aus) => new Echtbetrieb(x, aus, sockel) });
  await new Promise<void>(f => app.server.listen(0, '127.0.0.1', f));
  basis = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  await bis(async () => /ohne API-Guthaben/.test((await zustand()).hinweis));
});
after(async () => { await app.beenden(); w.strom?.end(); falsch.close(); falsch.closeAllConnections(); s.schliessen(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('To-do-Liste: beide sehen und verschieben alles, Claude bekommt nichts', async () => {
  for (const [wer, titel] of [['inhaber', 'Eins'], ['partner', 'Zwei'], ['partner', 'Drei']] as const) assert.equal((await ruf(wer, '/api/todo', 'POST', { titel })).status, 201);
  const l = async (spalte: string) => (await zustand('partner')).todos.filter((t: any) => t.spalte === spalte).map((t: any) => t.titel), id = async (t: string) => (await zustand()).todos.find((x: any) => x.titel === t).id;
  assert.deepEqual(await l('geplant'), ['Drei', 'Zwei', 'Eins']);
  assert.equal((await ruf('inhaber', `/api/todo/${await id('Eins')}`, 'PATCH', { spalte: 'geplant', vor: await id('Zwei') })).status, 200);
  assert.deepEqual(await l('geplant'), ['Drei', 'Eins', 'Zwei']);
  await ruf('partner', `/api/todo/${await id('Drei')}`, 'PATCH', { spalte: 'arbeit', vor: null }); await ruf('partner', `/api/todo/${await id('Zwei')}`, 'PATCH', { spalte: 'arbeit', vor: null });
  assert.deepEqual(await l('arbeit'), ['Drei', 'Zwei']); assert.deepEqual(await l('geplant'), ['Eins']);
  await ruf('partner', `/api/todo/${await id('Eins')}`, 'PATCH', { titel: 'Eins neu', notiz: '<b>x</b>' });
  assert.equal((await zustand()).todos.find((t: any) => t.titel === 'Eins neu').notiz, '<b>x</b>');
  for (const [weg, m, d, c] of [['/api/todo', 'POST', { titel: ' ' }, 400], ['/api/todo', 'POST', { titel: 'x'.repeat(201) }, 400], [`/api/todo/${await id('Zwei')}`, 'PATCH', { spalte: 'x' }, 400], ['/api/todo/9999', 'PATCH', { titel: 'a' }, 404]] as const) assert.equal((await ruf('inhaber', weg, m, d)).status, c, weg + JSON.stringify(d).slice(0, 40));
  assert.equal((await ruf('fremd', '/api/todo', 'POST', { titel: 'a' })).status, 401);
  assert.equal((await ruf('partner', `/api/todo/${await id('Zwei')}`, 'DELETE')).status, 200); assert.deepEqual(await l('arbeit'), ['Drei']);
  assert.equal(w.anfragen.length, 0);
});

test('Fernseher, Licht und Klimaanlage gelten für beide', async () => {
  assert.equal((await ruf('partner', '/api/fernseher', 'POST', { link: 'https://boese.example/watch?v=aqz-KE-bpKQ' })).status, 400);
  assert.equal((await ruf('partner', '/api/fernseher', 'POST', { link: 'https://youtu.be/aqz-KE-bpKQ?t=1m5s' })).status, 200);
  const tv = (await zustand()).dinge.tv; assert.equal(tv.id, 'aqz-KE-bpKQ'); assert.equal(tv.pos, 65); assert.equal(tv.von, 'Kim'); assert.equal(tv.laeuft, true);
  assert.equal((await ruf('inhaber', '/api/fernseher', 'POST', { nr: tv.nr, pos: 80, laeuft: false })).status, 200); assert.equal((await zustand('partner')).dinge.tv.laeuft, false);
  assert.equal((await ruf('inhaber', '/api/fernseher', 'POST', { nr: tv.nr + 1, pos: 80, laeuft: false })).status, 400); assert.equal((await ruf('inhaber', '/api/fernseher', 'POST', { nr: tv.nr, pos: -1, laeuft: true })).status, 400);
  await ruf('inhaber', '/api/fernseher', 'POST', { aus: true }); await ruf('partner', '/api/dinge', 'POST', { licht: false, klima: 'an' });
  const d = (await zustand()).dinge; assert.equal(d.tv, null); assert.equal(d.licht, false); assert.equal(d.klima, false);
  const kopf = await ruf('inhaber', '/'); assert.match(kopf.headers.get('content-security-policy')!, /frame-src https:\/\/www\.youtube\.com(;|$)/);
});

test('YouTube-Links in allen üblichen Formen', () => {
  for (const x of ['https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'youtube.com/watch?v=aqz-KE-bpKQ&feature=share', 'https://m.youtube.com/shorts/aqz-KE-bpKQ', 'https://music.youtube.com/watch?v=aqz-KE-bpKQ', 'https://www.youtube.com/live/aqz-KE-bpKQ', 'aqz-KE-bpKQ']) assert.equal(youtube(x)?.id, 'aqz-KE-bpKQ', x);
  for (const x of ['', 'https://youtube.com.boese.example/watch?v=aqz-KE-bpKQ', 'javascript:alert(1)', 'https://youtu.be/"><script>', 'https://vimeo.com/1', null, 5]) assert.equal(youtube(x), null, String(x));
});

test('Bestätigen: ein Klick genügt, danach liegt der Auftrag bereit und der Bericht landet im Regal', async () => {
  const id = await auftrag('Regen am Rhein'); let g = await finde(id);
  assert.equal(g.unbestaetigt, true); assert.equal(g.stand, 'Wartet auf Bestätigung');
  assert.equal(await selbst('partner', id, 'bestaetige'), 403); assert.equal(await selbst('inhaber', id, 'bestaetige'), 200); assert.equal(await selbst('inhaber', id, 'bestaetige'), 200);
  g = await finde(id, 'partner'); assert.equal(g.unbestaetigt, false); assert.equal(g.stand, 'Bereit zum Start'); assert.equal(g.frei, true);
  assert.equal(s.nachrichten().filter(n => /Alex hat Auftrag .* bestätigt/.test(n.text)).length, 1);
  await ruf('inhaber', '/api/nachrichten', 'POST', { text: 'Mein eigener Wunsch', auftrag: true }); const eigen = await finde(s.uebersicht()[0].id); assert.equal(eigen.unbestaetigt, false); assert.equal(eigen.stand, 'Bereit zum Start');
  await selbst('inhaber', id, 'nimm'); await selbst('inhaber', id, 'fertig', 'Es regnet jetzt.');
  const b = await (await ruf('partner', '/api/berichte')).json() as any[]; assert.equal(b.length, 1); assert.equal(b[0].bericht, 'Es regnet jetzt.'); assert.equal(b[0].von, 'Kim'); assert.equal((await ruf('fremd', '/api/berichte')).status, 401);
  assert.equal(w.anfragen.length, 0);
});

test('Mehrere Aufträge in einem Chat werden alle erkannt', () => {
  assert.deepEqual(nummern('Büro-Auftrag #4 von Kim:\n\nA\n\n---\n\nBüro-Auftrag #7 von Alex:\n\nB, siehe Büro-Auftrag #4'), [4, 7]); assert.deepEqual(nummern('Auftrag #3'), []); assert.deepEqual(nummern(undefined), []);
});

test('Agents antworten ohne KI mit dem, was wirklich stimmt, und sonst ehrlich', async () => {
  const a = s.agents().find(x => !x.leitung)!, frag = async (text: string, an?: number) => { const n = s.nachrichten(200).length; await ruf('partner', '/api/nachrichten', 'POST', { text, auftrag: false, ...(an && { an }) }); await bis(() => s.nachrichten(200).length >= n + 2); return s.nachrichten(200).at(-1)!; };
  let r = await frag('Hallo!', a.id); assert.equal(r.von_id, a.id); assert.match(r.text, /Kim/);
  r = await frag('Woran arbeitest du gerade?', a.id); assert.match(r.text, /nichts zu tun/);
  r = await frag('Welche Aufträge sind offen?'); assert.match(r.text, /Mein eigener Wunsch/);
  r = await frag('Wie berechnet man die Krümmung einer Schiene?', a.id); assert.match(r.text, /nur mit angeschlossener KI/);
  assert.equal(s.wartende().filter(x => x.art === 'gespraech').length, 0); assert.equal(w.anfragen.length, 0);
});

test('Spaziergänge folgen nur der Uhr und enden wieder am Platz', () => {
  const ziele = { kaffee: [20, 0], fenster: [[0, -13]], tisch: [[-19, 9, 0]], kino: [[-18, 2]] }; let unterwegs = 0;
  for (let id = 1; id < 30; id++) for (let t = 0; t < 400_000; t += 4000) {
    const p = plan(id, t, ziele); assert.deepEqual(p, plan(id, t, ziele)); if (!p) continue; unterwegs++;
    const o = stelle(p, [[0, 10], p.ort]); if (o) assert.ok([o.x, o.z].every(Number.isFinite) && Math.abs(o.x) < 25);
  }
  assert.ok(unterwegs > 300);
});
