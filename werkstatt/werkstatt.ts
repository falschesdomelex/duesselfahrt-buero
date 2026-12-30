// Werkstatt: startet Agents in abgeschotteten Containern und meldet dem Portal, was passiert.
// Läuft als eigener Dienst. Das Portal erreicht sie nur über einen Unix-Socket und bekommt den API-Key nie zu sehen.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { randomUUID } from 'node:crypto';
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { ABSCHOTTUNG, baue } from './behaelter.ts';
import { anweisung, ARTEN, FORMEN, pruefeAntwort, type Art } from './anweisungen.ts';
import { Archiv, type Ergebnis } from './archiv.ts';
import { pfadImSpiel, Sperren } from './sperren.ts';
import { erstelleVermittler, Kasse } from './vermittler.ts';

const DATEN = process.env.WERKSTATT_DATEN ?? '/var/lib/buero-werkstatt';
const LAUF = process.env.WERKSTATT_LAUF ?? '/run/buero';
const GEHEIM = process.env.WERKSTATT_ENV ?? '/etc/buero/.env';
const TOR = process.env.WERKSTATT_SOCKEL ?? path.join(LAUF, 'werkstatt.sock'); // nur diesen Socket bekommt das Portal zu sehen
const ZIEL = process.env.WERKSTATT_ZIEL ?? 'https://api.anthropic.com';
const NAME = process.env.WERKSTATT_NAME ?? 'buero';
const MODELL = 'claude-opus-5-6';
const LIMIT_MONAT = Number(process.env.WERKSTATT_LIMIT ?? 20);
// Dollar: je Auftrag mit allen Teilaufgaben, je Aufgabe, je Gespräch, Plan oder Prüfung
const LIMIT_AUFTRAG = 4, BUDGET_AUFTRAG = 2, BUDGET_LESEN: Record<string, number> = { gespraech: 0.5, plan: 0.7, pruefung: 0.7 };
const RUNDEN: Record<Art, number> = { arbeit: 80, gespraech: 15, plan: 25, pruefung: 25 };
const MAX_MINUTEN = 45, MAX_MB = 1500;
// Der Server hat 8 GB ohne Auslagerung. Alles zusammen bleibt mit Bauprobe darunter.
const PLAETZE = { arbeit: 3, lesen: 2 }, SPEICHER = { arbeit: '1600m', lesen: '700m' };

const zeit = () => new Date().toISOString();
const log = (t: string) => console.log(`${zeit()} ${t}`);

for (const o of [DATEN, LAUF, path.dirname(TOR)]) fs.mkdirSync(o, { recursive: true });
const kasse = new Kasse(path.join(DATEN, 'kasse.json'), LIMIT_MONAT, LIMIT_AUFTRAG);
const archiv = new Archiv(path.join(DATEN, 'spiel.git'), path.join(DATEN, 'arbeit'));
const sperren = new Sperren();
// Wird jedes Mal frisch gelesen: Ein neuer Key gilt ohne Neustart und steht in keiner Umgebungsvariable.
const schluessel = () => { try { return /^ANTHROPIC_API_KEY=["']?([^\s"']+)/m.exec(fs.readFileSync(GEHEIM, 'utf8'))?.[1] ?? null; } catch { return null; } };

/** Falls doch einmal etwas Geheimes in einer Ausgabe steht, wird es unkenntlich gemacht. */
export const maskiere = (t: string) => t
  .replace(/\b(sk-ant-|ghp_|github_pat_|gho_|xox[abp]-|AKIA|AIza)[\w-]{8,}/g, '$1•••')
  .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '••• privater Schlüssel •••')
  .replace(/((?:passwor[dt]|secret|token|api[_-]?key)["']?\s*[:=]\s*["'])[^"'\s]{6,}/gi, '$1•••');
const text = (w: unknown, max: number) => { const t = maskiere(typeof w === 'string' ? w : ''); return t.length > max ? `${t.slice(0, max)} …` : t; };

// ---------------------------------------------------------------- Ereignisse für das Portal
const start = randomUUID();
const ereignisse: { nr: number; [k: string]: unknown }[] = [];
const hoerer = new Set<http.ServerResponse>();
let zaehler = 0;
function melde(e: Record<string, unknown>) {
  const voll = { nr: ++zaehler, start, zeit: Date.now(), ...e };
  ereignisse.push(voll);
  if (ereignisse.length > 3000) ereignisse.splice(0, 500);
  for (const h of hoerer) h.write(JSON.stringify(voll) + '\n');
}

// ---------------------------------------------------------------- Aufträge
interface Lauf { id: number; nurLesen: boolean; kind: ChildProcess | null; stopp: string | null; container: string; name: string; fragen: Set<number> }
const laeufe = new Map<number, Lauf>();

const befehl = (datei: string, args: string[]) => new Promise<string>((ok, nein) =>
  execFile(datei, args, { encoding: 'utf8' }, (e, aus) => (e ? nein(e) : ok(aus))));

/** gruppe = der Auftrag der Chefs, zu dem dieser Lauf gehört. Alle Aufgaben einer Gruppe teilen sich Branch und Kostengrenze. */
interface Auftrag { id: number; gruppe: number; art: Art; agent: { name: string; rolle: string; leitung: boolean }; von: string; titel: string; text: string; bisher: string; dateien: string[]; chefs: string }

/** Änderungen am Archiv nacheinander, damit sich zwei gleichzeitige Enden nicht überholen. */
let letzte: Promise<unknown> = Promise.resolve();
const reihe = <T>(tun: () => Promise<T>): Promise<T> => { const p = letzte.then(tun); letzte = p.catch(() => {}); return p; };

const benenne = (id: number) => laeufe.get(id)?.name ?? 'jemand anderem';
/** Antworten auf Rückfragen aus dem Container. */
function antworte(l: Lauf, nr: number, d: object) { if (l.kind?.stdin?.writable) l.kind.stdin.write(JSON.stringify({ typ: 'antwort', nr, ...d }) + '\n'); }
function sperrAntwort(a: Auftrag, l: Lauf, d: any) {
  const r = sperren.nimm(a.id, d.datei), datei = pfadImSpiel(d.datei) ?? '';
  if (r.ok) return antworte(l, Number(d.nr), { ok: true });
  // Außerhalb des Spiels, etwa in /tmp, ist nichts zu reservieren. Dorthin kommt auch nichts ins Ergebnis.
  if (r.grund === 'ungueltig') return antworte(l, Number(d.nr), { ok: true });
  melde({ typ: 'belegt', auftrag: a.id, datei: text(datei, 200), ...(r.grund === 'belegt' && { von: r.von }) });
  antworte(l, Number(d.nr), { ok: false, grund: r.grund === 'belegt'
    ? `${datei} wird gerade von ${benenne(r.von)} bearbeitet. Mach ohne diese Datei weiter und erwähne es in deinem Bericht.`
    : `${datei} wurde geändert, seit du angefangen hast. Deine Kopie ist veraltet, lass diese Datei unverändert und erwähne es in deinem Bericht.` });
}

async function starte(a: Auftrag) {
  const nurLesen = a.art !== 'arbeit';
  const lauf: Lauf = { id: a.id, nurLesen, kind: null, stopp: null, container: `${NAME}-auftrag-${a.id}`, name: a.agent.name, fragen: new Set() };
  laeufe.set(a.id, lauf);
  const sockel = path.join(LAUF, `auftrag-${a.id}`);
  const v = erstelleVermittler({
    kasse, schluessel, ziel: ZIEL, protokoll: log,
    gebucht: id => melde({ typ: 'kosten', auftrag: id, betrag: kasse.auftrag(id), kosten: kasse.stand() }),
  }, a.id, a.gruppe);
  const uhren: NodeJS.Timeout[] = [];
  let ende: any = null, fehlerausgabe = '', ergebnis: (Ergebnis & { bau?: string }) | null = null, geaendert: string[] = [], frei = false;
  // Erst aufräumen, dann das Ende melden: Danach darf sofort der nächste Lauf beginnen.
  const freigeben = () => {
    if (frei) return;
    frei = true;
    for (const u of uhren) clearInterval(u);
    v.abbrechen();
    try { archiv.aufraeumen(a.id); fs.rmSync(sockel, { recursive: true, force: true }); } catch (e: any) { log(`Aufräumen ${a.id}: ${e.message}`); }
    if (!nurLesen) sperren.ende(a.id, geaendert);
    laeufe.delete(a.id);
  };
  try {
    const stand = await archiv.auschecken(a.id, a.gruppe);
    if (!nurLesen || a.art === 'pruefung') await befehl('chown', ['-R', '1000:1000', archiv.ordner(a.id)]);
    let zusatz = '';
    if (a.art === 'pruefung') {
      ergebnis = await archiv.gesamt(a.gruppe);
      if (!ergebnis) throw new Error('Es gibt keine Änderungen zu prüfen.');
      ergebnis.diff = ergebnis.diff.map(([art, z]) => [art, maskiere(z)]);
      const bau = await baue(archiv.ordner(a.id), `${lauf.container}-bau`);
      if (lauf.stopp) throw new Error('angehalten');
      ergebnis.bau = bau ? text(bau, 1500) : '';
      const zeilen = ergebnis.diff.map(([art, z]) => (art === '@' ? `\n--- ${z}` : art + z)).join('\n');
      zusatz = `\n\nBauprobe: ${bau ? `fehlgeschlagen\n${ergebnis.bau}` : 'erfolgreich'}\n\nAlle Änderungen${ergebnis.gekuerzt || zeilen.length > 40_000 ? ' (gekürzt, die Dateien liegen in /arbeit)' : ''}:\n${zeilen.slice(0, 40_000)}`;
    }
    fs.rmSync(sockel, { recursive: true, force: true });
    fs.mkdirSync(sockel, { mode: 0o711 });
    await new Promise<void>(f => v.server.listen(path.join(sockel, 'api.sock'), f));
    fs.chmodSync(path.join(sockel, 'api.sock'), 0o666);
    if (lauf.stopp) throw new Error('angehalten');

    const kind = spawn('docker', ['run', '-i', '--name', lauf.container, ...ABSCHOTTUNG(nurLesen ? SPEICHER.lesen : SPEICHER.arbeit),
      '-v', `${archiv.ordner(a.id)}:/arbeit${nurLesen ? ':ro' : ''}`, '-v', `${sockel}:/vermittler:ro`, 'buero-agent'],
    { stdio: ['pipe', 'pipe', 'pipe'] });
    lauf.kind = kind;
    kind.stdin.on('error', () => {});
    kind.stderr.on('data', d => { fehlerausgabe = (fehlerausgabe + d).slice(-3000); });
    uhren.push(setTimeout(() => stoppe(a.id, 'zeit'), MAX_MINUTEN * 60_000));
    uhren.push(setInterval(async () => {
      const mb = Number((await befehl('du', ['-sm', archiv.ordner(a.id)]).catch(() => '0')).split('\t')[0]);
      if (mb > MAX_MB) stoppe(a.id, 'platz');
    }, 15_000));

    const prompt = [a.bisher && `Bisheriger Verlauf im Team-Chat, nur zur Einordnung:\n${a.bisher}`, `${a.art === 'gespraech' ? 'Nachricht' : 'Auftrag'} von ${a.von}:\n${a.text}${zusatz}`].filter(Boolean).join('\n\n');
    kind.stdin.write(JSON.stringify({
      prompt, rolle: anweisung(a.art, a.agent, a.chefs), modell: MODELL, gruendlichkeit: a.art === 'gespraech' ? 'low' : 'medium', nurLesen, form: FORMEN[a.art],
      maxRunden: RUNDEN[a.art], maxBudget: BUDGET_LESEN[a.art] ?? BUDGET_AUFTRAG,
    }) + '\n');
    log(`Auftrag ${a.id} (${a.art}, Gruppe ${a.gruppe}): Container gestartet`);

    // Die Ausgabe stammt aus dem Container und wird deshalb nur geprüft und gekürzt weitergegeben.
    let menge = 0;
    for await (const zeile of readline.createInterface({ input: kind.stdout })) {
      if ((menge += zeile.length) > 50e6) { stoppe(a.id, 'platz'); break; }
      let d: any; try { d = JSON.parse(zeile); } catch { continue; }
      if (d?.typ === 'start') melde({ typ: 'start', auftrag: a.id, modell: text(d.modell, 60) });
      else if (d?.typ === 'text' || d?.typ === 'gedanke') melde({ typ: d.typ, auftrag: a.id, text: text(d.text, 1500) });
      else if (d?.typ === 'werkzeug') melde({ typ: 'werkzeug', auftrag: a.id, name: text(d.name, 40), datei: text(d.datei, 200), was: text(d.was, 200) });
      else if (d?.typ === 'diff' && Array.isArray(d.zeilen)) {
        const zeilen = d.zeilen.slice(0, 400).filter((z: unknown) => typeof z === 'string' && /^[ +-]/.test(z)).map((z: string) => [z[0], text(z.slice(1), 400)]);
        melde({ typ: 'diff', auftrag: a.id, datei: text(d.datei, 200), zeilen });
      } else if (d?.typ === 'sperre' && !nurLesen) sperrAntwort(a, lauf, d);
      else if (d?.typ === 'frage' && !nurLesen && Number.isSafeInteger(d.nr) && lauf.fragen.size < 2 && typeof d.text === 'string' && d.text.trim()) {
        lauf.fragen.add(d.nr);
        melde({ typ: 'frage', auftrag: a.id, frage: d.nr, text: text(d.text, 1500) });
      } else if (d?.typ === 'angekommen') melde({ typ: 'angekommen', auftrag: a.id, nachricht: Number(d.nr) || 0 });
      else if (d?.typ === 'ende') ende = { ok: d.ok === true, grund: text(d.grund, 60), text: text(d.text, 4000), ...(FORMEN[a.art] && { daten: pruefeAntwort(a.art, d.daten, text) }) };
    }
    await new Promise<void>(f => (kind.exitCode !== null || kind.signalCode ? f() : kind.once('close', () => f())));
    if (lauf.stopp) ende = { ok: false, grund: lauf.stopp, text: '' };
    ende ??= { ok: false, grund: 'abbruch', text: 'Der Agent wurde unerwartet beendet.' };

    if (!nurLesen && !['notaus', 'platz', 'neustart'].includes(lauf.stopp ?? '')) {
      ergebnis = await reihe(() => archiv.sichern(a.id, a.gruppe, stand, a.agent.name, a.titel, pfade => {
        // Auch was an der Reservierung vorbei geändert wurde, darf niemandem in die Quere kommen.
        for (const p of pfade) {
          const r = sperren.nimm(a.id, p);
          if (!r.ok) return r.grund === 'belegt' ? `${p} wurde geändert, obwohl ${benenne(r.von)} daran arbeitet` : `${p} wurde inzwischen von jemand anderem geändert`;
        }
        geaendert = pfade;
        return null;
      }));
      if (ergebnis) ergebnis.diff = ergebnis.diff.map(([art, z]) => [art, maskiere(z)]);
    }
    if (nurLesen && a.art !== 'pruefung') ergebnis = null;
    freigeben();
    melde({ typ: 'ende', auftrag: a.id, ...ende, ergebnis, betrag: kasse.auftrag(a.id) });
    log(`Auftrag ${a.id}: Ende (${ende.grund}), ${kasse.auftrag(a.id).toFixed(4)} $${ende.ok ? '' : ` ${ende.text.slice(0, 200)} ${fehlerausgabe.trim().slice(-300)}`}`);
  } catch (e: any) {
    log(`Auftrag ${a.id}: Fehler ${e?.message} ${fehlerausgabe.trim().slice(-300)}`);
    await befehl('docker', ['kill', lauf.container]).catch(() => {});
    freigeben();
    melde({ typ: 'ende', auftrag: a.id, ok: false, grund: lauf.stopp ?? 'werkstatt', text: lauf.stopp ? '' : text(e?.message, 300), ergebnis: a.art === 'pruefung' ? ergebnis : null, betrag: kasse.auftrag(a.id) });
  } finally { freigeben(); }
}

function stoppe(id: number, grund: string) {
  const l = laeufe.get(id);
  if (!l) return false;
  l.stopp ??= grund;
  for (const c of [l.container, `${l.container}-bau`]) execFile('docker', ['kill', c], () => {});
  return true;
}

// ---------------------------------------------------------------- Schnittstelle für das Portal
const wort = (w: unknown, max: number) => { if (typeof w !== 'string' || !w.trim() || w.length > max) throw new Error('Ungültige Angabe'); return w.trim(); };
const nummer = (w: unknown) => { if (!Number.isSafeInteger(w) || (w as number) < 1) throw new Error('Ungültige Nummer'); return w as number; };
const stand = () => ({ start, notaus: kasse.notaus, schluessel: !!schluessel(), kosten: kasse.stand(), laufend: [...laeufe.keys()] });

const server = http.createServer(async (req, res) => {
  const json = (code: number, d: unknown) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(d)); };
  try {
    const url = new URL(req.url ?? '/', 'http://x'), weg = `${req.method} ${url.pathname}`;
    if (weg === 'GET /stand') return json(200, stand());
    if (weg === 'GET /strom') {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      const ab = url.searchParams.get('start') === start ? Number(url.searchParams.get('ab')) || 0 : 0;
      res.write(JSON.stringify({ typ: 'stand', ...stand() }) + '\n');
      for (const e of ereignisse) if (e.nr > ab) res.write(JSON.stringify(e) + '\n');
      hoerer.add(res);
      const puls = setInterval(() => res.write('\n'), 20_000);
      req.on('close', () => { clearInterval(puls); hoerer.delete(res); });
      return;
    }
    let roh = '';
    for await (const t of req) { roh += t; if (roh.length > 200_000) return json(413, { fehler: 'Zu groß' }); }
    const d = JSON.parse(roh || '{}');
    if (weg === 'POST /auftrag') {
      if (!ARTEN.includes(d.art)) throw new Error('Ungültige Art');
      const a: Auftrag = {
        id: nummer(d.id), gruppe: nummer(d.gruppe), art: d.art, von: wort(d.von, 90), titel: wort(d.titel, 2000), text: wort(d.text, 20_000), bisher: typeof d.bisher === 'string' ? d.bisher.slice(-6000) : '',
        agent: { name: wort(d.agent?.name, 80), rolle: wort(d.agent?.rolle, 40), leitung: d.agent?.leitung === true },
        chefs: wort(d.chefs, 160),
        dateien: Array.isArray(d.dateien) ? d.dateien.slice(0, 30).map(pfadImSpiel).filter((p: string | null): p is string => !!p) : [],
      };
      const nurLesen = a.art !== 'arbeit';
      if (kasse.notaus) return json(409, { fehler: 'Not-Aus ist aktiv.' });
      if (!schluessel()) return json(409, { fehler: 'Auf dem Server ist noch kein API-Key hinterlegt.' });
      const k = kasse.stand();
      if (k.verbraucht >= k.limit) return json(409, { fehler: 'Das Monatslimit ist erreicht.' });
      if (laeufe.has(a.id) || [...laeufe.values()].filter(l => l.nurLesen === nurLesen).length >= (nurLesen ? PLAETZE.lesen : PLAETZE.arbeit)) return json(409, { fehler: 'Alle Plätze sind belegt.', voll: true });
      if (!nurLesen) {
        const belegt = sperren.beginne(a.id, a.dateien);
        if (belegt) return json(409, { fehler: `${belegt.datei} ist belegt.`, datei: belegt.datei, von: benenne(belegt.von) });
      }
      void starte(a);
      return json(202, { ok: true });
    }
    if (weg === 'POST /nachricht') {
      const kind = laeufe.get(nummer(d.id))?.kind;
      if (!kind?.stdin?.writable) return json(409, { fehler: 'Der Auftrag läuft nicht mehr.' });
      kind.stdin.write(JSON.stringify({ nr: nummer(d.nr), text: `Nachricht von ${wort(d.von, 60)}:\n${wort(d.text, 4000)}` }) + '\n');
      return json(202, { ok: true });
    }
    if (weg === 'POST /antwort') {
      const l = laeufe.get(nummer(d.id));
      if (!l?.fragen.has(d.frage) || !l.kind?.stdin?.writable) return json(409, { fehler: 'Darauf wartet niemand mehr.' });
      antworte(l, d.frage, { text: wort(d.text, 4000) });
      return json(202, { ok: true });
    }
    if (weg === 'POST /abbruch') return json(200, { ok: stoppe(nummer(d.id), d.neu === true ? 'neustart' : 'abbruch-chef') });
    if (weg === 'POST /notaus') {
      kasse.notausSetzen(d.aktiv === true);
      if (d.aktiv === true) for (const id of laeufe.keys()) stoppe(id, 'notaus');
      log(`Not-Aus ${d.aktiv === true ? 'ausgelöst' : 'aufgehoben'}`);
      return json(200, stand());
    }
    // Den Ordner legt nur einspielen.sh an (root). Von außen kommt hier keine Angabe herein.
    if (weg === 'POST /einspielen') {
      const neu = path.join(DATEN, 'neuer-stand');
      if (!fs.existsSync(neu)) return json(409, { fehler: 'Es liegt kein neuer Spielstand bereit.' });
      const r = await reihe(() => archiv.einspielen(neu, async ordner => {
        await befehl('chown', ['-R', '1000:1000', ordner]);
        return baue(ordner, `${NAME}-einspielen`);
      }));
      log(`Einspielen: ${r.text}`);
      return json(200, r);
    }
    if (weg === 'POST /uebernehmen') return json(200, await reihe(() => archiv.uebernehmen(nummer(d.id), wort(d.wer, 60))));
    json(404, { fehler: 'Unbekannt' });
  } catch (e: any) { log(`Anfrage ${req.method} ${req.url}: ${e?.message}`); if (!res.headersSent) json(400, { fehler: text(e?.message, 200) }); else res.end(); }
});

// Reste eines früheren Laufs beenden, bevor Neues beginnt.
const alt = (await befehl('docker', ['ps', '-aq', '--filter', `name=^/?${NAME}-auftrag-`])).split('\n').filter(Boolean);
if (alt.length) await befehl('docker', ['rm', '-f', ...alt]).catch(() => {});

fs.rmSync(TOR, { force: true });
server.listen(TOR, () => { fs.chmodSync(TOR, 0o660); log(`Werkstatt bereit. Verbrauch im Monat: ${kasse.stand().verbraucht.toFixed(2)} $ von ${LIMIT_MONAT} $. API-Key: ${schluessel() ? 'vorhanden' : 'fehlt noch'}`); });
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { for (const id of laeufe.keys()) stoppe(id, 'neustart'); setTimeout(() => process.exit(0), laeufe.size ? 1500 : 0); });
