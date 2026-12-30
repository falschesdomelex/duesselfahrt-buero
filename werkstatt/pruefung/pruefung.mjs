// Prüft die echte Werkstatt samt Containern auf dem Server, mit nachgestellter API. Aufruf: betrieb/pruefen.sh
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { testApi, anfragen } from './testapi.mjs';

const T = fs.mkdtempSync(`${process.env.PRUEFUNG_ORT ?? '/tmp'}/buero-pruefung-`);
const api = testApi();
await new Promise(f => api.listen(0, '127.0.0.1', f));
execFileSync('git', ['clone', '-q', '--bare', process.env.PRUEFUNG_ARCHIV ?? '/var/lib/buero-werkstatt/spiel.git', `${T}/daten/spiel.git`]);
fs.writeFileSync(`${T}/key`, '# Probe\nANTHROPIC_API_KEY=test-kein-echter-key\n');
const w = spawn(process.execPath, [path.join(import.meta.dirname, '..', 'werkstatt.ts')], {
  env: { ...process.env, WERKSTATT_DATEN: `${T}/daten`, WERKSTATT_LAUF: `${T}/lauf`, WERKSTATT_ENV: `${T}/key`, WERKSTATT_SOCKEL: `${T}/lauf/werkstatt.sock`, WERKSTATT_ZIEL: `http://127.0.0.1:${api.address().port}`, WERKSTATT_NAME: 'pruefung' }, stdio: 'inherit',
});
const sock = `${T}/lauf/werkstatt.sock`;
const ruf = (methode, weg, d) => new Promise((f, n) => {
  const r = http.request({ socketPath: sock, path: weg, method: methode }, a => { let t = ''; a.on('data', x => t += x).on('end', () => f({ code: a.statusCode, d: JSON.parse(t) })); });
  r.on('error', n); r.end(d ? JSON.stringify(d) : undefined);
});
const ereignisse = [];
const bis = async (was, ms = 90000) => { const ende = Date.now() + ms; while (Date.now() < ende) { const e = ereignisse.find(was); if (e) return e; await new Promise(f => setTimeout(f, 100)); } throw new Error(`Zeit abgelaufen: ${was}`); };
const git = (...a) => execFileSync('git', ['--git-dir', `${T}/daten/spiel.git`, ...a], { encoding: 'utf8' }).trim();
const ok = t => console.log(`  ok  ${t}`);
const agent = { name: 'Test Person', rolle: 'Frontend' }, chef = { name: 'Test Leitung', rolle: 'Teamleiter', leitung: true };
const los = (id, text, d = {}) => ruf('POST', '/auftrag', { id, gruppe: id, art: 'arbeit', agent, von: 'Alex', chefs: 'Alex (Inhaber) und Kim (Partner)', titel: 'Prüfauftrag', text, ...d });
const ende = id => bis(e => e.typ === 'ende' && e.auftrag === id);
let fehler = 0;
try {
  for (let i = 0; i < 100 && !fs.existsSync(sock); i++) await new Promise(f => setTimeout(f, 100));
  http.get({ socketPath: sock, path: '/strom' }, a => { let rest = ''; a.on('data', t => { rest += t; const z = rest.split('\n'); rest = z.pop(); for (const x of z) if (x) ereignisse.push(JSON.parse(x)); }); });
  const main = git('rev-parse', 'main');

  console.log('Ein Auftrag und ein Gespräch');
  const t0 = Date.now();
  assert.equal((await los(1, 'Bitte eine Notiz ergänzen')).code, 202);
  await bis(e => e.typ === 'start' && e.auftrag === 1);
  assert.equal((await ruf('POST', '/nachricht', { id: 1, nr: 5, von: 'Kim', text: 'Bitte kurz halten' })).code, 202);
  await bis(e => e.typ === 'angekommen' && e.nachricht === 5); ok('Nachricht erreicht den laufenden Agent');
  assert.equal((await los(3, 'Woran arbeitest du?', { art: 'gespraech', von: 'Kim' })).code, 202);
  const frage = await ende(3);
  assert.ok(frage.ok && /nichts Offenes/.test(frage.text) && frage.ergebnis === null, JSON.stringify(frage)); ok('Gespräch parallel und nur lesend');
  const e1 = await ende(1);
  console.log(`  Auftrag dauerte ${((Date.now() - t0) / 1000).toFixed(1)} s, Bericht: ${e1.text}`);
  assert.ok(e1.ok, JSON.stringify(e1));
  assert.match(e1.text, /Nachricht habe ich berücksichtigt/);
  assert.deepEqual(e1.ergebnis.dateien.map(x => `${x.art} ${x.pfad}`), ['neu docs/notiz.md', 'geändert src/style.css']); ok('Branch enthält genau die Änderungen, dist fehlt');
  assert.equal(git('rev-parse', 'main'), main); ok('freigegebener Stand unverändert');
  assert.ok(ereignisse.some(e => e.typ === 'diff' && e.datei === 'src/style.css' && e.zeilen.some(z => z[0] === '+'))); ok('Änderungen live gemeldet');
  assert.ok(!JSON.stringify(ereignisse).includes('geheim-123456')); ok('Geheimnis im Text unkenntlich');

  const proben = JSON.stringify(anfragen.flatMap(a => a.k.messages ?? []).flatMap(m => Array.isArray(m.content) ? m.content : []).filter(b => b.type === 'tool_result' && JSON.stringify(b).includes('NUTZER')).at(-1));
  for (const m of [/NUTZER 1000/, /NETZ lo\s/, /INTERNET ZU/, /SYSTEM GESCHUETZT/, /FREMDES 0/, /built in/]) assert.match(proben, m);
  assert.ok(!proben.includes('test-kein-echter-key')); ok('Container ohne Key, ohne Netz, ohne Zugriff auf den Server; Spiel lässt sich bauen');
  assert.ok(anfragen.every(a => a.kopf['x-api-key'] === 'test-kein-echter-key' && !a.kopf.authorization)); ok('Key kommt erst im Vermittlungsdienst dazu');

  console.log('Teamleiter plant');
  assert.equal((await los(20, 'Kommentar in DATEI=src/hud.js\n\nDein Team:\n- Person 7: Test Person, Frontend, frei', { art: 'plan', agent: chef })).code, 202);
  const plan = await ende(20);
  assert.deepEqual(plan.daten?.aufgaben.map(a => [a.person, a.dateien]), [[7, ['src/hud.js']]], JSON.stringify(plan)); ok('Plan kommt geprüft und in fester Form an');

  console.log('Drei Agents gleichzeitig');
  const js = git('ls-tree', '-r', '--name-only', 'main', 'src').split('\n').filter(p => p.endsWith('.js') && p !== 'src/main.js').slice(0, 4), t2 = Date.now();
  assert.equal((await los(31, `DATEI=${js[0]} FRAGE`, { gruppe: 30, dateien: [js[0]] })).code, 202);
  assert.deepEqual((await los(32, 'x', { gruppe: 40, dateien: [js[3], js[0]] })).d, { fehler: `${js[0]} ist belegt.`, datei: js[0], von: 'Test Person' }); ok('zweiter Auftrag an derselben Datei wird abgelehnt');
  assert.equal((await los(33, `DATEI=${js[1]} ZUSATZ=${js[0]}`, { gruppe: 30, dateien: [js[1]] })).code, 202);
  assert.equal((await los(34, `DATEI=${js[2]}`, { gruppe: 30, dateien: [js[2]] })).code, 202);
  assert.equal((await los(35, 'x')).d.voll, true); ok('mehr als drei gleichzeitig startet nicht');
  const f = await bis(e => e.typ === 'frage' && e.auftrag === 31);
  assert.equal((await ruf('POST', '/antwort', { id: 31, frage: f.frage, text: 'Nur diese Stelle, bitte.' })).code, 202);
  await bis(e => e.typ === 'belegt' && e.auftrag === 33 && e.datei === js[0] && e.von === 31); ok('Datei eines anderen bleibt gesperrt');
  const drei = await Promise.all([31, 33, 34].map(ende));
  console.log(`  zusammen ${((Date.now() - t2) / 1000).toFixed(1)} s, freier Speicher ${Math.round(Number(/MemAvailable:\s+(\d+)/.exec(fs.readFileSync('/proc/meminfo', 'utf8'))[1]) / 1024)} MB`);
  assert.ok(drei.every(e => e.ok), JSON.stringify(drei.map(e => [e.grund, e.text])));
  assert.deepEqual(drei.map(e => e.ergebnis.dateien.map(x => x.pfad)), [[js[0]], [js[1]], [js[2]]]); ok('jeder hat nur seine Datei geändert');
  assert.ok(JSON.stringify(anfragen.map(a => a.k.messages)).includes('Nur diese Stelle, bitte.')); ok('Rückfrage beantwortet, Agent arbeitet weiter');

  console.log('Teamleiter prüft');
  assert.equal((await los(36, 'Prüfauftrag\n\nAufgabe 31, Test Person: x', { gruppe: 30, art: 'pruefung', agent: chef })).code, 202);
  const p = await ende(36);
  assert.ok(p.ok && p.daten?.ok === true && p.ergebnis.bau === '', JSON.stringify(p).slice(0, 800));
  assert.deepEqual(p.ergebnis.dateien.map(x => x.pfad).sort(), js.slice(0, 3).sort()); ok('Prüfung sieht alle Änderungen gemeinsam, Bauprobe erfolgreich');
  assert.match(JSON.stringify(anfragen.at(-1).k.messages), /Bauprobe: erfolgreich/);

  console.log('  Modelle:', [...new Set(anfragen.map(a => `${a.k.model} ${JSON.stringify({ ...a.k.output_config, format: a.k.output_config?.format?.type })} max ${a.k.max_tokens}`))].join(' | '));
  console.log('  Werkzeuge:', [...new Set(anfragen.flatMap(a => (a.k.tools ?? []).map(t => t.name + (t.type ? `(${t.type})` : ''))))].join(','));
  const s1 = (await ruf('GET', '/stand')).d;
  const soll = anfragen.filter(a => a.pfad.startsWith('/v1/messages') && !a.pfad.includes('count')).reduce((n, a) => n + (a.k.model.includes('haiku') ? 1000 * .5 + 10000 * .05 + 200 * 2.5 : 1000 * 4 + 10000 * .2 + 200 * 20) / 1e6, 0);
  assert.ok(Math.abs(s1.kosten.verbraucht - soll) < 1e-9, `${s1.kosten.verbraucht} statt ${soll}`); ok(`Kosten richtig gezählt: ${soll.toFixed(4)} $`);

  console.log('Freigabe und neuer Spielstand');
  assert.deepEqual((await ruf('POST', '/uebernehmen', { id: 1, wer: 'Alex' })).d, { ok: true });
  assert.deepEqual((await ruf('POST', '/uebernehmen', { id: 30, wer: 'Alex' })).d, { ok: true });
  assert.match(git('show', 'main:src/style.css').split('\n')[0], /Geändert im Büro/);
  for (const x of js.slice(0, 3)) assert.match(git('show', `main:${x}`), /Büro: angepasst/); ok('Freigabe übernimmt beide Aufträge mit allen Teilaufgaben');
  // Neuer Stand vom PC: Ausgangsstand plus eine eigene Änderung. Was freigegeben wurde, muss bleiben.
  const neu = `${T}/daten/neuer-stand`, bereit = aendern => { fs.rmSync(neu, { recursive: true, force: true }); fs.mkdirSync(neu); execFileSync('git', ['--git-dir', `${T}/daten/spiel.git`, '--work-tree', neu, 'checkout', '-f', main, '--', '.'], { env: { ...process.env, GIT_INDEX_FILE: `${T}/idx` } }); aendern(); };
  bereit(() => { fs.appendFileSync(`${neu}/index.html`, '\n<!-- vom PC -->\n'); fs.writeFileSync(`${neu}/.env`, 'GEHEIM=1'); });
  const ein = (await ruf('POST', '/einspielen', {})).d;
  assert.ok(ein.ok, JSON.stringify(ein)); console.log(`  ${ein.text}`);
  assert.match(git('show', 'main:index.html'), /vom PC/); assert.match(git('show', 'main:src/style.css'), /Geändert im Büro/);
  assert.ok(!git('ls-tree', '-r', '--name-only', 'main').split('\n').includes('.env')); ok('neuer Stand vereint mit Freigegebenem, .env bleibt draußen');
  const vorher = git('rev-parse', 'main');
  bereit(() => fs.writeFileSync(`${neu}/src/main.js`, 'das ist ( kein Code'));
  const schlecht = (await ruf('POST', '/einspielen', {})).d;
  assert.match(schlecht.text, /nicht bauen/); assert.equal(git('rev-parse', 'main'), vorher); ok(`kaputter Stand wird abgelehnt: ${schlecht.text.split('\n')[0]}`);

  console.log('Not-Aus');
  assert.equal((await los(4, 'LANG warten')).code, 202);
  await bis(e => e.typ === 'werkzeug' && e.auftrag === 4);
  const t1 = Date.now();
  await ruf('POST', '/notaus', { aktiv: true });
  assert.equal((await ende(4)).grund, 'notaus'); ok(`Not-Aus beendet den Agent nach ${Date.now() - t1} ms`);
  assert.equal(execFileSync('docker', ['ps', '-q', '--filter', 'name=pruefung-auftrag'], { encoding: 'utf8' }), '');
  assert.equal((await los(5, 'x')).code, 409); ok('nach Not-Aus startet nichts Neues');
  await ruf('POST', '/notaus', { aktiv: false });
  fs.rmSync(`${T}/key`);
  assert.match((await los(6, 'x')).d.fehler, /API-Key/); ok('ohne Key startet nichts');
  assert.deepEqual(fs.readdirSync(`${T}/daten/arbeit`), []); ok('Arbeitskopien aufgeräumt');
} catch (e) { fehler = 1; console.error('FEHLER', e); }
w.kill(); api.close(); api.closeAllConnections();
setTimeout(() => { fs.rmSync(T, { recursive: true, force: true }); console.log(fehler ? 'NICHT BESTANDEN' : 'ALLES BESTANDEN'); process.exit(fehler); }, 1800);
