// Ohne API-Key: Aufträge sammeln und selbst erledigen. Dazu PC-Meldungen, Kosten, Passwort und Einladung.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import { hashPasswort, tokenHash } from '../server/auth.ts';
import { zufallsAussehen } from '../server/aussehen.ts';
import { kalendertag, Speicher } from '../server/speicher.ts';
import { Echtbetrieb, ersteBesetzung } from '../server/echt.ts';
import { erstelleApp, neueEinladung } from '../server/app.ts';
import { Sitzungen } from '../server/sitzungen.ts';
// @ts-ignore
import { uebersetze } from '../pc/melden.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'buero4-')), wurzel = path.resolve(import.meta.dirname, '..');
const sockel = process.platform === 'win32' ? `\\\\.\\pipe\\buero-test4-${process.pid}` : path.join(tmp, 'w.sock');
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
const TOKEN = 'nur-fuer-tests-nur-fuer-tests';
let app: ReturnType<typeof erstelleApp>, basis = '';
const cookie: Record<string, string> = Object.fromEntries((['inhaber', 'partner'] as const).map(r => [r, `buero=${s.sitzungNeu(s.kontoLogin(r)!.id, 60_000)}`]));
const ruf = (wer: string, weg: string, methode = 'GET', d?: unknown, kopf: Record<string, string> = {}) => fetch(basis + weg, {
  method: methode, redirect: 'manual', headers: { origin: basis, cookie: cookie[wer] ?? '', ...(d !== undefined && { 'content-type': 'application/json' }), ...kopf }, body: d === undefined ? undefined : JSON.stringify(d),
});
const selbst = async (wer: string, id: number, aktion: string, bericht?: string) => (await ruf(wer, `/api/auftraege/${id}/selbst`, 'POST', { aktion, bericht })).status;
const pc = async (d: unknown, token = TOKEN) => (await fetch(`${basis}/api/pc`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(d) })).status;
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

test('Ohne API-Key: Partner gibt Auftrag, Inhaber erledigt ihn selbst, nichts startet von allein', async () => {
  const id = await auftrag('Hupe lauter machen');
  let g = await finde(id, 'partner');
  assert.equal(g.von, 'Kim'); assert.equal(g.stand, 'Wartet auf Bestätigung'); assert.equal(g.frei, true);
  assert.equal(await selbst('partner', id, 'nimm'), 403);
  assert.equal(await selbst('inhaber', id, 'fertig', 'x'), 409);
  assert.equal(await selbst('inhaber', id, 'nimm'), 200);
  g = await finde(id, 'partner');
  assert.equal(g.stand, 'Bei Alex in Arbeit'); assert.equal(g.selbst, true); assert.equal(s.wartende().length, 0); assert.equal(s.laufende().length, 0);
  assert.equal(await selbst('inhaber', id, 'fertig', ''), 400);
  assert.equal(await selbst('inhaber', id, 'fertig', 'Die Hupe ist lauter.'), 200);
  g = await finde(id, 'partner');
  assert.equal(g.aktiv, false); assert.equal(g.stand, 'Erledigt'); assert.equal(g.bericht, 'Die Hupe ist lauter.');
  assert.ok(s.nachrichten().some(n => /Alex hat Auftrag .* erledigt, der Wunsch kam von Kim/.test(n.text)));
  assert.equal(w.anfragen.length, 0);
});

test('Zurückgeben, abbrechen, und mit API-Key geht es von allein weiter', async () => {
  const id = await auftrag('Himmel dunkler'), weg = await auftrag('Straße breiter');
  assert.equal(await selbst('inhaber', id, 'nimm'), 200); assert.equal(await selbst('inhaber', id, 'zurueck'), 200);
  assert.equal((await finde(id)).frei, true); assert.equal(s.kinder(id).length, 1);
  assert.equal(await selbst('inhaber', weg, 'nimm'), 200);
  assert.equal((await ruf('partner', `/api/auftraege/${weg}/abbruch`, 'POST', {})).status, 200);
  assert.equal((await finde(weg)).aktiv, false); assert.equal(s.kinder(weg)[0].status, 'fehler');
  assert.equal(w.anfragen.length, 0);
  w.schluessel = true; meldeStand();
  await bis(() => w.anfragen.some(a => a.weg === '/auftrag' && a.d.art === 'plan' && a.d.gruppe === id));
  assert.equal(await selbst('inhaber', id, 'nimm'), 409); // das Team ist schon dran
  await ruf('inhaber', `/api/auftraege/${id}/abbruch`, 'POST', {});
});

test('PC-Meldungen: nur mit Schlüssel, nur grobe Angaben, Geheimes wird verdeckt', async () => {
  const m = { sitzung: 'a'.repeat(16), tut: 'aendert', projekt: 'Spiel', datei: 'src/audio.js' };
  assert.equal(await pc(m), 401);
  s.wertSetzen('pc_token', tokenHash(TOKEN));
  assert.equal(await pc(m, `${TOKEN}x`), 401);
  assert.equal((await fetch(`${basis}/api/pc`, { method: 'POST', headers: { cookie: cookie.inhaber, 'content-type': 'application/json' }, body: JSON.stringify(m) })).status, 401);
  assert.equal(await pc({ ...m, sitzung: '../x' }), 400); assert.equal(await pc({ ...m, tut: 'constructor' }), 400);
  assert.equal(await pc({ ...m, befehl: 'streng geheim', prompt: 'streng geheim' }), 200);
  const z = await zustand('partner');
  assert.deepEqual({ ...z.sitzungen[0], zeit: 0 }, { id: 'a'.repeat(16), projekt: 'Spiel', tut: 'Ändert', datei: 'src/audio.js', aktiv: true, auftrag: null, zeit: 0 });
  assert.ok(!JSON.stringify(z).includes('streng geheim'));
  for (const datei of ['.env', 'config/.env.local', 'daten/testzugang.txt', 'a/api-key', 'x/id_ed25519', 'server.key', 'meine_secrets.json']) { await pc({ ...m, datei }); assert.equal((await zustand()).sitzungen[0].datei, 'geschützte Datei', datei); }
  await pc({ ...m, datei: 'src/keyboard.js' }); assert.equal((await zustand()).sitzungen[0].datei, 'src/keyboard.js');
  await pc({ ...m, tut: 'ende' }); assert.equal((await zustand()).sitzungen.length, 0);
});

test('Auftrag über den PC: beginnt mit der Eingabe und endet mit dem Bericht', async () => {
  w.schluessel = false; meldeStand();
  await bis(async () => (await zustand()).hinweis);
  const id = await auftrag('Bäume höher');
  await pc({ sitzung: 'b'.repeat(16), tut: 'denkt', projekt: 'Spiel', datei: '', auftrag: id });
  assert.equal((await finde(id)).selbst, true);
  await pc({ sitzung: 'b'.repeat(16), tut: 'liest', projekt: 'Spiel', datei: '' });
  assert.equal((await zustand()).sitzungen[0].auftrag, id);
  assert.equal(await pc({ fertig: true, auftrag: id, bericht: 'Die Bäume sind höher.' }), 200);
  assert.equal((await finde(id)).stand, 'Erledigt');
  assert.equal(await pc({ fertig: true, auftrag: id, bericht: 'noch einmal' }), 409);
});

test('Alte Sitzungen verschwinden', () => {
  const x = new Sitzungen(() => {});
  x.melde({ sitzung: 'c'.repeat(16), tut: 'befehl', projekt: 'P' });
  x.aufraeumen(Date.now() + 13 * 60_000); assert.equal(x.liste()[0].aktiv, false);
  x.aufraeumen(Date.now() + 31 * 60_000); assert.equal(x.liste().length, 0);
});

test('Hook: nur freigegebene Ordner, keine Eingaben oder Befehle', () => {
  const spiel = path.join(tmp, 'spiel'), ordner = [{ name: 'Spiel', pfad: spiel }], fall = (d: object) => uebersetze({ session_id: 's1', cwd: spiel, hook_event_name: 'PreToolUse', ...d }, ordner)!;
  const a = fall({ tool_name: 'Edit', tool_input: { file_path: path.join(spiel, 'src', 'a.js'), new_string: 'GEHEIM' } });
  assert.deepEqual([a.projekt, a.datei, a.tut], ['Spiel', 'src/a.js', 'aendert']);
  assert.ok(!JSON.stringify([a, fall({ tool_name: 'Bash', tool_input: { command: 'echo GEHEIM' } })]).includes('GEHEIM'));
  assert.equal(fall({ tool_name: 'Read', tool_input: { file_path: path.join(spiel, '.env') } }).datei, 'geschützte Datei');
  const c = fall({ cwd: path.join(tmp, 'privat'), tool_name: 'Read', tool_input: { file_path: path.join(tmp, 'privat', 'tagebuch.txt') } });
  assert.deepEqual([c.projekt, c.datei], ['Anderes Projekt', '']);
  const p = fall({ hook_event_name: 'UserPromptSubmit', prompt: 'Büro-Auftrag #12 von Kim: GEHEIM' });
  assert.equal(p.auftrag, 12); assert.ok(!JSON.stringify(p).includes('GEHEIM'));
  assert.equal(fall({ cwd: path.join(tmp, 'privat'), hook_event_name: 'UserPromptSubmit', prompt: 'Büro-Auftrag #12' }).auftrag, undefined);
});

test('Hooks eintragen und entfernen lässt andere Einstellungen unberührt', async () => {
  const heim = path.join(tmp, 'heim'), datei = path.join(heim, '.claude', 'settings.json'), env = { ...process.env, BUERO_HEIM: heim, BUERO_ADRESSE: 'http://localhost:9' };
  const vorher = { model: 'opus', permissions: { deny: ['Read(x)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'eigener' }] }] } };
  fs.mkdirSync(path.dirname(datei), { recursive: true }); fs.writeFileSync(datei, JSON.stringify(vorher));
  const skript = path.join(wurzel, 'pc', 'einrichten.mjs'), ein = () => execFileSync(process.execPath, [skript, `Spiel=${tmp}`], { env, encoding: 'utf8' }).trim();
  const hash = ein(); assert.match(hash, /^[a-f0-9]{64}$/); assert.equal(ein(), hash); // zweimal ist wie einmal
  const e = JSON.parse(fs.readFileSync(datei, 'utf8'));
  assert.deepEqual([e.model, e.permissions], [vorher.model, vorher.permissions]); assert.equal(e.hooks.Stop.length, 2); assert.equal(e.hooks.PreToolUse.length, 1);
  // Ohne erreichbares Büro bleibt der Hook still und bremst nicht.
  const h = e.hooks.UserPromptSubmit[0].hooks[0], r = spawnSync(h.command, h.args, { input: JSON.stringify({ session_id: 'x', cwd: tmp, hook_event_name: 'UserPromptSubmit', prompt: 'Büro-Auftrag #3 von Kim' }), encoding: 'utf8', timeout: 8000 });
  assert.equal(r.status, 0); assert.equal(r.stderr, ''); assert.match(JSON.parse(r.stdout).hookSpecificOutput.additionalContext, /fertig 3 /);
  execFileSync(process.execPath, [skript, 'entfernen'], { env });
  assert.deepEqual(JSON.parse(fs.readFileSync(datei, 'utf8')), vorher);
  // Die Aufrufe oben halten alles an, auf einem vollen Rechner länger als 5 s. Hier merkt der Test, dass alte Verbindungen inzwischen zu sind.
  await new Promise(f => setTimeout(f, 200));
});

test('Kosten: neu begonnene Läufe zählen dazu, Bericht nach Tag, Person, Agent', () => {
  const g = s.auftragNeu('Kostenprobe', 'Kim', null), a = s.agents()[1], x = s.auftragNeu('Teil', 'Kim', a.id, { art: 'arbeit', gruppe: g.id });
  const melde = (n: number) => (app.sim as any).kostenLauf(s.auftrag(x.id), n);
  melde(0.2); melde(0.5); melde(0.5); melde(0.1); // 0.1 ist kleiner als 0.5: der Lauf hat von vorn begonnen
  assert.ok(Math.abs(s.auftrag(x.id)!.kosten - 0.6) < 1e-9); assert.ok(Math.abs(s.auftrag(g.id)!.kosten - 0.6) < 1e-9);
  const k = s.kostenBericht();
  assert.equal(k.tage.length, 30); assert.equal(k.tage.at(-1)!.tag, kalendertag(Date.now())); assert.ok(Math.abs(k.tage.at(-1)!.betrag - 0.6) < 1e-9);
  assert.equal(k.personen[0].name, 'Kim'); assert.equal(k.agents[0].name, `${a.vorname} ${a.nachname}`); assert.equal(k.auftraege[0].id, g.id);
});

test('Dateien: gepackt, mit Prüfmarke, Bibliothek nur nach Anmeldung', async () => {
  const r = await ruf('inhaber', '/three.core.min.js');
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-encoding'), 'gzip');
  assert.equal((await ruf('inhaber', '/three.core.min.js', 'GET', undefined, { 'if-none-match': r.headers.get('etag')! })).status, 304);
  assert.equal((await ruf('', '/three.core.min.js')).status, 302);
});

test('Inhaber: eigenes Passwort per Einmal-Code, Anmeldung mit dem Namen', async () => {
  const loese = (code: string) => ruf('', '/api/einloesen', 'POST', { code, passwort: 'inhaber-passwort' });
  assert.equal((await loese(neueEinladung(s, 'inhaber', -1))).status, 401); // abgelaufen
  const code = neueEinladung(s, 'inhaber', 60_000), r = await loese(code);
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { ok: true, konto: 'inhaber', name: 'Alex' });
  assert.equal((await loese(code)).status, 401);
  assert.equal((await ruf('partner', '/api/zustand')).status, 200); // der Partner bleibt angemeldet
  cookie.inhaber = r.headers.get('set-cookie')!.split(';')[0];
  const an = (konto: string) => ruf('', '/api/login', 'POST', { konto, passwort: 'inhaber-passwort' });
  assert.equal((await an('ALEX')).status, 200); assert.equal((await an('inhaber')).status, 200); assert.equal((await an('Kim')).status, 401);
  assert.equal((await zustand()).ich.rolle, 'inhaber');
});

test('Einladung: Partner setzt sein Passwort selbst, der Code gilt einmal', async () => {
  assert.equal((await ruf('partner', '/api/einladung', 'POST', {})).status, 403);
  const { code } = await (await ruf('inhaber', '/api/einladung', 'POST', {})).json() as any;
  assert.match(code, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/); assert.ok(!s.wert('einladung', '').includes(code.replaceAll('-', '')));
  const loese = (c: string, passwort: string) => ruf('', '/api/einloesen', 'POST', { code: c, passwort });
  assert.equal((await loese('AAAA-AAAA-AAAA-AAAA', 'langes-passwort')).status, 401);
  assert.equal((await loese(code, 'kurz')).status, 400);
  const r = await loese(code.toLowerCase(), 'eigenes-passwort');
  assert.equal(r.status, 200); assert.equal((await r.json() as any).konto, 'partner');
  assert.equal((await loese(code, 'nochmal-passwort')).status, 401);
  assert.equal((await ruf('partner', '/api/zustand')).status, 401); // die alte Anmeldung ist weg
  cookie.partner = r.headers.get('set-cookie')!.split(';')[0]; assert.equal((await zustand('partner')).ich.rolle, 'partner');
  assert.equal((await ruf('partner', '/api/passwort', 'POST', { alt: 'falsch', neu: 'neues-passwort-1' })).status, 403);
  assert.equal((await ruf('partner', '/api/passwort', 'POST', { alt: 'eigenes-passwort', neu: 'neues-passwort-1' })).status, 200);
  assert.equal((await ruf('', '/api/login', 'POST', { konto: 'partner', passwort: 'neues-passwort-1' })).status, 200);
});
