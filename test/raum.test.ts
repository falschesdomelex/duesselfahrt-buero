// Gemeinsam im 3D-Büro: Laufwege, Bewegung der anderen und die Weitergabe der Positionen.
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
import { erstelleApp } from '../server/app.ts';
// @ts-ignore
import { Grundriss, Spur, winkel } from '../public/laufen.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'raum-')), s = new Speicher(path.join(tmp, 'b.sqlite'));
for (const rolle of ['inhaber', 'partner'] as const) s.kontoSetzen({ login: rolle, name: rolle, rolle, passwort: hashPasswort('probe-' + rolle), totp: null, test: true, aussehen: zufallsAussehen() });
const app = erstelleApp({ speicher: s, oeffentlich: path.resolve(import.meta.dirname, '../public'), lokal: true, takt: 1e6 });
let basis = '';
before(async () => { await new Promise<void>(f => app.server.listen(0, '127.0.0.1', f)); basis = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`; });
after(async () => { await app.beenden(); s.schliessen(); fs.rmSync(tmp, { recursive: true, force: true }); });
const konto = (rolle: string) => s.konten().find(k => k.rolle === rolle)!.id;
const cookie = (rolle: string) => `buero=${s.sitzungNeu(konto(rolle), 60_000)}`;
const ruf = (weg: string, c: string, daten?: object) => fetch(basis + weg, { method: daten ? 'POST' : 'GET', headers: { cookie: c, origin: basis, ...(daten && { 'content-type': 'application/json' }) }, ...(daten && { body: JSON.stringify(daten) }) });
/** Öffnet den Live-Strom und sammelt die Meldungen aus dem Raum. */
function strom(c: string) {
  const alle: any[] = []; let weck = () => {};
  const req = http.get(basis + '/api/strom', { headers: { cookie: c } }, r => { let rest = ''; r.on('data', t => { rest += t; const teile = rest.split('\n\n'); rest = teile.pop()!; for (const x of teile) { const m = /^event: raum\ndata: (.*)$/s.exec(x); if (m) alle.push(JSON.parse(m[1]!)); } weck(); }); r.on('error', () => {}); });
  req.on('error', () => {});
  const offen = new Promise<void>(f => req.on('response', () => f()));
  const bis = async (wahr: () => boolean) => { const ende = Date.now() + 5000; while (!wahr()) { if (Date.now() > ende) throw new Error('keine Meldung: ' + JSON.stringify(alle)); await new Promise<void>(f => { weck = f; setTimeout(f, 50); }); } };
  return { alle, offen, bis, zu: () => req.destroy() };
}

test('Zwei Personen sehen sich, und wer geht, verschwindet', async () => {
  const a = cookie('inhaber'), b = cookie('partner'), A = strom(a), B = strom(b);
  await Promise.all([A.offen, B.offen]);
  assert.equal((await ruf('/api/raum', a, { x: 1.234, z: -2, r: 0.5, h: 2, k: 1, y: 0.456, s: 2 })).status, 204);
  await B.bis(() => B.alle.length === 1);
  const { t, ...erste } = B.alle[0]; assert.ok(Math.abs(Date.now() - t) < 5000);
  assert.deepEqual(erste, { id: konto('inhaber'), x: 1.23, z: -2, r: 0.5, h: 2, k: 1, y: 0.46, s: 2 });
  assert.equal(A.alle.length, 0, 'die eigene Bewegung kommt nicht zurück');
  assert.deepEqual((await (await ruf('/api/zustand', b)).json() as any).raum, [erste]);
  await ruf('/api/raum', a, { weg: true });
  await B.bis(() => B.alle.length === 2);
  assert.deepEqual(B.alle[1], { id: konto('inhaber'), weg: true });
  await ruf('/api/raum', a, { x: 0, z: 0, r: 0, h: 0 }); await B.bis(() => B.alle.length === 3);
  A.zu(); await B.bis(() => B.alle.length === 4); // Verbindung getrennt
  assert.equal(B.alle[3].weg, true);
  assert.equal((await ruf('/api/raum', a, { x: 0, z: 0, r: 0, h: 0 })).status, 409, 'ohne Verbindung bleibt niemand stehen');
  B.zu();
});

test('Unsinnige Positionen und Fremde werden abgewiesen', async () => {
  const b = cookie('partner'), B = strom(b); await B.offen;
  for (const d of [{}, { x: '1', z: 0, r: 0 }, { x: 1e9, z: 0, r: 0 }, { x: null, z: 0, r: 0 }, { x: 0, z: 0, r: 0, y: 'hoch' }]) assert.equal((await ruf('/api/raum', b, d)).status, 400);
  assert.equal((await ruf('/api/raum', '', { x: 0, z: 0, r: 0 })).status, 401);
  assert.equal((await ruf('/api/raum', b, { x: 0, z: 0, r: 0, h: 99, k: 'ja', y: 99, s: 7 })).status, 204);
  const o = (await (await ruf('/api/zustand', b)).json() as any).raum[0];
  assert.equal(o.h, 0); assert.equal(o.k, 0); assert.ok(o.y <= 3); assert.equal(o.s, 0);
  B.zu();
});

test('Laufen: nicht durch Wände, an ihnen entlang, Weg um Hindernisse', () => {
  const g = new Grundriss([-10, -10, 10, 10], [[-4, -0.5, 4, 0.5]]);
  let p = [0, 3]; for (let i = 0; i < 200; i++) p = g.schritt(p[0], p[1], 0, -0.1);
  assert.ok(p[1] >= 0.8 - 1e-6, 'bleibt vor der Wand'); 
  const q = g.schritt(p[0], p[1], 0.5, -0.5); assert.ok(q[0] > p[0] + 0.3, 'gleitet seitlich weiter');
  assert.deepEqual(g.schritt(9.6, 9.6, 50, 50).map((x: number) => x <= 9.7), [true, true]);
  const weg = g.weg(0, 3, 0, -3); let von = [0, 3], lang = 0;
  assert.ok(weg.length >= 2); assert.deepEqual(weg.at(-1), [0, -3]);
  for (const w of weg) { assert.ok(g.sicht(von[0], von[1], w[0], w[1]), 'jedes Stück ist frei'); lang += Math.hypot(w[0] - von[0]!, w[1] - von[1]!); von = w; }
  assert.ok(lang < 13, `kein großer Umweg: ${lang}`);
  assert.ok(g.frei(...(g.naechster(0, 0) as [number, number])), 'aus einem Hindernis heraus');
  // Ein Kämmerchen ohne Tür: der Weg endet am nächsten erreichbaren Punkt davor
  const zu = new Grundriss([-10, -10, 10, 10], [[-4, -4, 4, -3.8], [-4, 3.8, 4, 4], [-4, -4, -3.8, 4], [3.8, -4, 4, 4]]), davor = zu.weg(0, 8, 0, 2).at(-1)!;
  assert.ok(zu.erreichbar(davor[0], davor[1]) && davor[1] > 4, `endet draußen: ${davor}`); assert.equal(zu.erreichbar(0, 0), false);
});

test('Die Bewegung der anderen wird geglättet, Drehungen nehmen den kurzen Weg', () => {
  const sp = new Spur(100); sp.neu({ x: 0, z: 0, r: 3 }, 0); sp.neu({ x: 1, z: 0, r: -3 }, 100);
  const m = sp.bei(150); assert.ok(Math.abs(m.x - 0.5) < 1e-9); assert.ok(Math.abs(m.r) > 3);
  // Zehn Meldungen auf einen Schlag, wie nach einem Stocker: der Abstand bleibt erhalten
  const st = new Spur(100); st.neu({ x: 0, z: 0, r: 0, t: 5000 }, 40); for (let i = 1; i <= 10; i++) st.neu({ x: i, z: 0, r: 0, t: 5000 + i * 100 }, 1040);
  assert.ok(Math.abs(st.bei(1040).x - 9) < 0.3); assert.ok(Math.abs(st.bei(1090).x - 9.5) < 0.3);
  assert.equal(sp.bei(1000).x, 1); assert.ok(Math.abs(winkel(3, -3) - (Math.PI * 2 - 6)) < 1e-9);
});
