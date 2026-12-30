// HTTP-Schnittstelle: Anmeldung, Büro-Zustand, Live-Strom und Aktionen.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { Anmeldesperre, LEERER_HASH, hashPasswort, pruefePasswort, pruefeTotp, tokenHash } from './auth.ts';
import { Echtbetrieb, begonnen } from './echt.ts';
import { berichte, Dinge, SPALTEN, Todos } from './gemeinsam.ts';
import { PcTeam, kennungen, schild, type Einsatz } from './pcteam.ts';
import { Sitzungen } from './sitzungen.ts';
import { HERKUENFTE, OPTIONEN, pruefeAussehen, zufallsAussehen, zufallsName } from './aussehen.ts';
import { ROLLEN, Simulation, type Ausgang, type Betrieb } from './simulation.ts';
import type { Agent, Auftrag, Konto, KontoRolle, Speicher } from './speicher.ts';

const SITZUNG_MS = 7 * 24 * 3600_000;
const TYPEN: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
/** So viele Haltungen und Emotes kennt public/haltung.js. */
const HALTUNGEN = 15;
const OEFFENTLICH = new Set(['/login.html', '/login.js', '/stil.css', '/punkte.js', '/uebergabe.js', '/schrift.woff2', '/schrift-ext.woff2', '/icon.svg']);

class Fehler extends Error {
  code: number;
  constructor(code: number, text: string) { super(text); this.code = code; }
}

export interface AppOptionen {
  speicher: Speicher; oeffentlich: string;
  /** Nur lokal: erlaubt http und ausschließlich localhost als Host. */
  lokal: boolean;
  /** Hostname im echten Betrieb, z. B. buero.example.de */
  host?: string;
  takt?: number;
  /** Ohne Angabe läuft der Testbetrieb. */
  betrieb?: (s: Speicher, aus: Ausgang) => Betrieb;
}

/** pc: Arbeitet er gerade als Subagent in Claude? claude: Unter welchem Namen kennt Claude ihn? */
export function agentAnsicht(s: Speicher, a: Agent, pc?: Einsatz, claude = '') {
  // Ein echter Lauf im Büro geht vor. Was in Claude fertig wurde, verdeckt nichts, das noch jemand ansehen muss.
  if (pc && (pc.aktiv ? a.status !== 'arbeitet' : a.status === 'wartet')) return {
    id: a.id, leitung: !!a.leitung, vorname: a.vorname, nachname: a.nachname, herkunft: a.herkunft, rolle: a.rolle, aussehen: a.aussehen, claude, pc: true,
    status: pc.aktiv ? 'arbeitet' : 'fertig', hinweis: schild(pc), auftrag: null, schritte: [], schrittNr: 0, datei: pc.datei, diff: [],
    warteschlange: s.offene(a.id).map(o => ({ id: o.gruppe ?? o.id, titel: o.titel, von: o.von, warum: o.warum })),
  };
  // Während eines Gesprächs tritt der letzte Auftrag in den Hintergrund.
  const spricht = !a.leitung && a.status === 'arbeitet' && !!a.hinweis;
  const auftrag = spricht ? null : s.auftrag(a.auftrag_id);
  // Nach außen zählt die Nummer, unter der die Chefs den Auftrag kennen.
  const haupt = auftrag && (s.auftrag(auftrag.gruppe) ?? auftrag);
  return {
    id: a.id, leitung: !!a.leitung, vorname: a.vorname, nachname: a.nachname, herkunft: a.herkunft, rolle: a.rolle,
    aussehen: a.aussehen, status: a.status, hinweis: a.hinweis, claude, pc: false,
    auftrag: auftrag && { id: haupt!.id, titel: auftrag.titel, von: auftrag.von, freigabe: haupt!.freigabe, kosten: auftrag.kosten, laeuft: auftrag.status === 'laeuft' },
    schritte: spricht ? [] : a.schritte, schrittNr: a.schritt_nr, datei: a.datei,
    diff: spricht ? [] : a.schritt_nr >= 2 || a.status === 'fertig' ? a.diff : [],
    warteschlange: s.offene(a.id).map(o => ({ id: o.gruppe ?? o.id, titel: o.titel, von: o.von, warum: o.warum })),
  };
}

/** Ein Auftrag der Chefs mit allem, was das Team daraus gemacht hat. */
export function auftragAnsicht(s: Speicher, g: Auftrag, ruht = false) {
  const inhaber = s.konten().find(k => k.rolle === 'inhaber')?.name;
  const kinder = s.kinder(g.id), letzter = kinder.at(-1), aktiv = g.status === 'offen' || g.status === 'laeuft';
  const frei = aktiv && !kinder.some(begonnen), eigen = kinder.find(k => k.art === 'selbst');
  const stand = !aktiv ? { offen: 'Wartet auf Freigabe', uebernommen: 'Übernommen', verworfen: 'Nicht übernommen', '': g.status === 'fertig' ? 'Erledigt' : 'Nicht abgeschlossen' }[g.freigabe]
    : eigen ? `Bei ${inhaber} in Arbeit` : frei && !g.bestaetigt && g.von !== inhaber ? 'Wartet auf Bestätigung' : ruht && frei ? 'Bereit zum Start' : !letzter ? 'Wartet auf ein Team' : letzter.art === 'pruefung' ? (letzter.status === 'laeuft' ? 'Wird geprüft' : 'Wartet auf die Prüfung')
      : letzter.art === 'plan' ? (letzter.status === 'laeuft' ? 'Wird geplant' : 'Wartet auf den Teamleiter') : kinder.some(k => k.art === 'arbeit' && k.status === 'laeuft') ? 'In Arbeit' : 'Wartet';
  return {
    id: g.id, titel: g.titel, von: g.von, status: g.status, aktiv, stand, freigabe: g.freigabe, kosten: g.kosten, ergebnis: !!g.ergebnis && g.freigabe !== '',
    /** Kann der Inhaber ihn noch selbst nehmen, hat er ihn schon, und was hat er dazu geschrieben? */
    frei, unbestaetigt: frei && !g.bestaetigt && g.von !== inhaber, selbst: aktiv && !!eigen, bericht: eigen?.bericht ?? '',
    aufgaben: kinder.filter(k => k.art === 'arbeit').map(k => ({ id: k.id, titel: k.titel, agent: k.agent_id, status: k.status, warum: k.status === 'offen' ? k.warum : '' })),
  };
}

const EINLADUNG: Record<KontoRolle, string> = { partner: 'einladung', inhaber: 'einladung_inhaber' };
/** Erstellt einen Einmal-Code. Gespeichert wird nur sein Prüfwert. */
export function neueEinladung(s: Speicher, rolle: KontoRolle, dauer: number) {
  const code = Array.from({ length: 16 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join('');
  s.wertSetzen(EINLADUNG[rolle], `${tokenHash(code)}:${Date.now() + dauer}`);
  return code.match(/.{4}/g)!.join('-');
}

export function erstelleApp(o: AppOptionen) {
  const { speicher: s } = o;
  const sperre = new Anmeldesperre();
  const stroeme = new Set<{ res: http.ServerResponse; konto: number; token: string }>();

  const senden = (typ: string, daten: unknown, ohne = 0) => {
    const text = `event: ${typ}\ndata: ${JSON.stringify(daten)}\n\n`;
    for (const st of stroeme) if (st.konto !== ohne) st.res.write(text);
  };
  const aus: Ausgang = {
    agent: id => { const a = s.agent(id); if (a) senden('agent', ansicht(a)); },
    nachricht: n => senden('nachricht', n),
    verlauf: v => senden('verlauf', v),
    kosten: () => senden('kosten', kosten()),
    notaus: aktiv => senden('notaus', { aktiv, von: '' }),
    betrieb: () => senden('betrieb', { hinweis: sim.hinweis() }),
    auftraege: () => senden('auftraege', auftraege()),
  };
  const auftraege = () => (sim.test ? [] : s.uebersicht().map(g => auftragAnsicht(s, g, !!sim.hinweis())));
  const sim: Betrieb = o.betrieb ? o.betrieb(s, aus) : new Simulation(s, aus);
  const sitzungen = new Sitzungen(l => senden('sitzungen', l));
  const pcTeam = new PcTeam(id => aus.agent(id));
  if (sim instanceof Echtbetrieb) sim.einsatzVon = id => { const e = pcTeam.einsatz(id); return e?.aktiv ? `Ich arbeite gerade in Claude mit: ${schild(e)}.` : ''; };
  // Namen für Claude gibt es erst, wenn ein PC verbunden ist.
  const namen = () => (s.wert('pc_token', '') ? kennungen(s.agents()) : new Map<number, string>());
  const ansicht = (a: Agent, n = namen()) => agentAnsicht(s, a, pcTeam.einsatz(a.id), n.get(a.id) ?? '');
  /** Was der PC wissen muss, um das Team als Subagents in Claude anzulegen. */
  const teamliste = () => { const n = namen(); return s.agents().map(a => ({ id: a.id, claude: n.get(a.id), name: `${a.vorname} ${a.nachname}`, rolle: a.rolle, leitung: !!a.leitung })); };
  const todos = new Todos(s), dinge = new Dinge();
  const online = (id: number) => [...stroeme].some(x => x.konto === id);
  const kosten = () => ({ verbraucht: Number(s.wert('kosten', '0')), limit: Number(s.wert('limit', '20')) });
  const chefs = () => s.konten().map(k => ({ id: k.id, name: k.name, rolle: k.rolle, aussehen: k.aussehen, online: online(k.id) }));

  /** Wer gerade durch das 3D-Büro läuft. Nur im Arbeitsspeicher, nichts davon wird aufgezeichnet. */
  const raum = new Map<number, { x: number; z: number; r: number; h: number; k: number; y: number; s: number }>();
  const raumWeg = (id: number) => { if (raum.delete(id)) senden('raum', { id, weg: true }); };

  // Ohne Zuschauer pausiert der Testbetrieb, damit sich nichts sinnlos ansammelt.
  const uhr = setInterval(() => { if (stroeme.size) sim.takt(Date.now()); }, o.takt ?? 1000);
  const puls = setInterval(() => { sitzungen.aufraeumen(); pcTeam.aufraeumen(); for (const st of stroeme) st.res.write(': puls\n\n'); }, 25_000);
  uhr.unref(); puls.unref();

  const token = (req: http.IncomingMessage) => /(?:^|;\s*)buero=([\w-]{20,100})/.exec(req.headers.cookie ?? '')?.[1] ?? '';
  const cookie = (wert: string, sekunden: number) =>
    `buero=${wert}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${sekunden}${o.lokal ? '' : '; Secure'}`;

  function json(res: http.ServerResponse, code: number, daten: unknown, kopf: http.OutgoingHttpHeaders = {}) {
    res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...kopf });
    res.end(JSON.stringify(daten));
  }

  async function koerper(req: http.IncomingMessage): Promise<Record<string, any>> {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) throw new Fehler(415, 'Nur JSON ist erlaubt.');
    const teile: Buffer[] = [];
    let groesse = 0;
    for await (const t of req) {
      groesse += t.length;
      if (groesse > 16_384) throw new Fehler(413, 'Die Anfrage ist zu groß.');
      teile.push(t);
    }
    let d: unknown;
    try { d = JSON.parse(Buffer.concat(teile).toString('utf8') || '{}'); } catch { throw new Fehler(400, 'Ungültiges JSON.'); }
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Fehler(400, 'Ungültige Anfrage.');
    return d as Record<string, any>;
  }

  const text = (w: unknown, name: string, max: number): string => {
    const t = typeof w === 'string' ? w.trim() : '';
    if (!t) throw new Fehler(400, `${name} fehlt.`);
    if (t.length > max) throw new Fehler(400, `${name} ist zu lang (höchstens ${max} Zeichen).`);
    return t;
  };
  const nurInhaber = (k: Konto) => { if (k.rolle !== 'inhaber') throw new Fehler(403, 'Das darf nur der Inhaber.'); };
  const aussehen = (w: unknown) => {
    const a = pruefeAussehen(w);
    if (!a) throw new Fehler(400, 'Das Aussehen enthält unbekannte Werte.');
    return a;
  };
  const holeAgent = (id: string) => {
    const a = s.agent(Number(id));
    if (!a) throw new Fehler(404, 'Diesen Agent gibt es nicht mehr.');
    return a;
  };

  /** Im echten Betrieb steht der eigene HTTPS-Vermittler davor; der letzte Eintrag stammt von ihm. */
  const absender = (req: http.IncomingMessage) => (o.lokal ? '' : String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim()) || req.socket.remoteAddress || '';
  const passwortNeu = (w: unknown) => {
    const p = typeof w === 'string' ? w : '';
    if (p.length < 10 || p.length > 200) throw new Fehler(400, 'Das neue Passwort braucht mindestens 10 Zeichen.');
    return hashPasswort(p);
  };
  /** Nach einem neuen Passwort: überall abmelden, nur hier angemeldet bleiben. */
  function neuAngemeldet(res: http.ServerResponse, k: Konto) {
    for (const st of stroeme) if (st.konto === k.id) st.res.end();
    json(res, 200, { ok: true, konto: k.login, name: k.name }, { 'set-cookie': cookie(s.sitzungNeu(k.id, SITZUNG_MS), SITZUNG_MS / 1000) });
  }
  /** Mit dem Einladungscode setzt jemand sein eigenes Passwort. Der Code gilt einmal. */
  async function einloesen(req: http.IncomingMessage, res: http.ServerResponse) {
    const d = await koerper(req), wer = `code:${absender(req)}`, warte = sperre.wartezeit(wer);
    if (warte) throw new Fehler(429, `Zu viele Versuche. Bitte ${warte} Sekunden warten.`);
    const code = String(d.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 40);
    const k = s.konten().find(x => { const [hash, bis] = s.wert(EINLADUNG[x.rolle], ':0').split(':'); return !!hash && Date.now() <= Number(bis) && gleich(hash, code); });
    if (!k) {
      sperre.fehlschlag(wer);
      throw new Fehler(401, 'Der Einladungscode stimmt nicht oder ist abgelaufen.');
    }
    s.kontoPasswort(k.id, passwortNeu(d.passwort));
    s.wertSetzen(EINLADUNG[k.rolle], ':0');
    sperre.erfolg(wer);
    neuAngemeldet(res, k);
  }
  const gleich = (hash: string, klartext: string) => { const a = Buffer.from(hash), b = Buffer.from(tokenHash(klartext)); return a.length === b.length && timingSafeEqual(a, b); };

  /** Meldungen vom PC des Inhabers: welche Claude-Sitzung woran arbeitet, und fertige Aufträge. */
  async function vomPc(req: http.IncomingMessage, res: http.ServerResponse) {
    const hash = s.wert('pc_token', ''), t = /^Bearer ([\w-]{20,100})$/.exec(req.headers.authorization ?? '')?.[1] ?? '';
    if (!hash || !gleich(hash, t)) throw new Fehler(401, 'Dieser PC ist nicht verbunden.');
    const d = await koerper(req), ich = s.konten().find(k => k.rolle === 'inhaber')!, nr = Number(d.auftrag) || 0;
    if (d.fertig === true) {
      sim.selbst(nr, ich, 'nimm');
      const grund = sim.selbst(nr, ich, 'fertig', text(d.bericht, 'Der Bericht', 2000));
      if (grund) throw new Fehler(409, grund);
      return json(res, 200, { ok: true });
    }
    if (d.team === true) return json(res, 200, { ok: true, team: teamliste() });
    // Hört ein Subagent auf, sagt das nichts über die Sitzung selbst.
    const helfer = d.helfer !== undefined;
    if (!(helfer && d.phase === 'ende') && !sitzungen.melde(d)) throw new Fehler(400, 'Ungültige Meldung.');
    if (d.tut === 'ende') pcTeam.sitzungEnde(String(d.sitzung));
    if (helfer) {
      const a = Number.isSafeInteger(d.agent) ? s.agent(d.agent) : null, an = s.auftrag(sitzungen.auftrag(d.sitzung));
      const v = a ? pcTeam.melde(d, a.id, an?.status === 'laeuft' ? an.id : null) : null;
      if (v === false) throw new Fehler(400, 'Ungültige Meldung.');
      if (v) aus.verlauf(s.verlaufNeu(a!.id, v.art, v.text));
    }
    if (nr) sim.selbst(nr, ich, 'nimm'); // Wer mit dem Auftrag anfängt, hat ihn auch genommen.
    return json(res, 200, { ok: true, ...(d.tut === 'denkt' && { team: teamliste() }) });
  }

  async function anmelden(req: http.IncomingMessage, res: http.ServerResponse) {
    const d = await koerper(req);
    const login = String(d.konto ?? '').trim().toLowerCase().slice(0, 60);
    const ip = absender(req);
    const schluessel = [`ip:${ip}`, `konto:${ip}:${login}`];
    const warte = Math.max(...schluessel.map(k => sperre.wartezeit(k)));
    if (warte) throw new Fehler(429, `Zu viele Versuche. Bitte ${warte} Sekunden warten.`);

    const k = s.kontoLogin(login);
    const passwortOk = pruefePasswort(String(d.passwort ?? '').slice(0, 200), k?.passwort ?? LEERER_HASH);
    const schritt = k?.totp ? pruefeTotp(k.totp, String(d.code ?? '').replace(/\s/g, ''), k.totp_schritt) : 0;
    if (!k || !passwortOk || schritt === null) {
      schluessel.forEach(x => sperre.fehlschlag(x));
      throw new Fehler(401, 'Konto, Passwort oder Einmalcode stimmt nicht.');
    }
    schluessel.forEach(x => sperre.erfolg(x));
    if (schritt) s.totpBenutzt(k.id, schritt);
    json(res, 200, { ok: true }, { 'set-cookie': cookie(s.sitzungNeu(k.id, SITZUNG_MS), SITZUNG_MS / 1000) });
  }

  function strom(req: http.IncomingMessage, res: http.ServerResponse, k: Konto) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
    res.write('retry: 2000\n\n');
    const eintrag = { res, konto: k.id, token: token(req) };
    stroeme.add(eintrag);
    senden('chefs', chefs());
    req.on('close', () => { if (!stroeme.delete(eintrag)) return; if (!online(k.id)) raumWeg(k.id); senden('chefs', chefs()); });
  }

  async function api(req: http.IncomingMessage, res: http.ServerResponse, pfad: string, k: Konto) {
    const weg = `${req.method} ${pfad}`;
    const m = /^\/api\/agents\/(\d+)(\/verlauf)?$/.exec(pfad);

    if (weg === 'GET /api/zustand') {
      return json(res, 200, {
        ich: { id: k.id, name: k.name, rolle: k.rolle, login: k.login }, chefs: chefs(),
        agents: s.agents().map(a => ansicht(a)), nachrichten: s.nachrichten(),
        notaus: s.wert('notaus', '0') === '1', kosten: kosten(),
        optionen: OPTIONEN, rollen: ROLLEN, herkuenfte: HERKUENFTE.map(h => ({ id: h.id, label: h.label })),
        testbetrieb: sim.test, hinweis: sim.hinweis(), auftraege: auftraege(), sitzungen: sitzungen.liste(),
        raum: [...raum].map(([id, o]) => ({ id, ...o })), dinge: dinge.stand(), todos: todos.liste(),
      });
    }
    if (weg === 'GET /api/kosten') return json(res, 200, s.kostenBericht());
    if (weg === 'POST /api/passwort') {
      const d = await koerper(req), wer = `alt:${k.id}`, warte = sperre.wartezeit(wer);
      if (warte) throw new Fehler(429, `Zu viele Versuche. Bitte ${warte} Sekunden warten.`);
      if (!pruefePasswort(String(d.alt ?? '').slice(0, 200), k.passwort)) { sperre.fehlschlag(wer); throw new Fehler(403, 'Das bisherige Passwort stimmt nicht.'); }
      sperre.erfolg(wer);
      s.kontoPasswort(k.id, passwortNeu(d.neu));
      return neuAngemeldet(res, k);
    }
    if (weg === 'POST /api/einladung') {
      await koerper(req);
      nurInhaber(k);
      if (!o.lokal) throw new Fehler(409, 'Im öffentlichen Betrieb braucht jedes Konto einen Einmalcode. Bitte auf dem Server einrichten: npm run konto -- partner');
      return json(res, 200, { code: neueEinladung(s, 'partner', SITZUNG_MS) });
    }
    const eigen = /^\/api\/auftraege\/(\d+)\/selbst$/.exec(pfad);
    if (eigen && req.method === 'POST') {
      const d = await koerper(req);
      nurInhaber(k);
      if (!['bestaetige', 'nimm', 'zurueck', 'fertig'].includes(d.aktion)) throw new Fehler(400, 'Unbekannte Aktion.');
      const grund = sim.selbst(Number(eigen[1]), k, d.aktion, d.aktion === 'fertig' ? text(d.bericht, 'Der Bericht', 2000) : '');
      if (grund) throw new Fehler(409, grund);
      return json(res, 200, { ok: true });
    }
    if (weg === 'GET /api/strom') return strom(req, res, k);
    if (weg === 'POST /api/logout') {
      const t = token(req);
      s.sitzungEnde(t);
      for (const st of stroeme) if (st.token === t) st.res.end();
      return json(res, 200, { ok: true }, { 'set-cookie': cookie('', 0) });
    }
    if (weg === 'POST /api/nachrichten') {
      const d = await koerper(req);
      const t = text(d.text, 'Der Text', 2000);
      const an = d.an == null ? s.leitung() : holeAgent(String(d.an));
      sim.vonMensch(k, an, t, d.auftrag === true);
      return json(res, 201, { ok: true });
    }
    if (weg === 'POST /api/vorschlag') {
      const d = await koerper(req);
      const h = HERKUENFTE.some(x => x.id === d.herkunft) ? String(d.herkunft) : undefined;
      const name = zufallsName(h, new Set(s.agents().map(a => `${a.vorname} ${a.nachname}`)));
      // Beim Neuwürfeln einer bestehenden Figur zählt deren eigener Vorname.
      const vorname = typeof d.vorname === 'string' ? d.vorname : name.vorname;
      return json(res, 200, { ...name, aussehen: zufallsAussehen(h ? name.herkunft : undefined, Math.random, vorname) });
    }
    if (weg === 'POST /api/agents') {
      const d = await koerper(req);
      if (s.agents().length > 60) throw new Fehler(409, 'Das Büro ist voll (höchstens 60 Agents).');
      if (!HERKUENFTE.some(h => h.id === d.herkunft)) throw new Fehler(400, 'Unbekannte Namensherkunft.');
      const a = s.agentNeu({
        vorname: text(d.vorname, 'Der Vorname', 30), nachname: text(d.nachname, 'Der Nachname', 30),
        herkunft: d.herkunft, rolle: text(d.rolle, 'Die Rolle', 30), aussehen: aussehen(d.aussehen),
      });
      sim.begruessen(a, k);
      return json(res, 201, { id: a.id });
    }
    if (weg === 'POST /api/raum') {
      const d = await koerper(req);
      if (d.weg === true) raumWeg(k.id);
      else {
        const zahl = (w: unknown, max: number) => { if (typeof w !== 'number' || !Number.isFinite(w) || Math.abs(w) > max) throw new Fehler(400, 'Ungültige Position.'); return Math.round(w * 100) / 100; };
        const ganz = (w: unknown, max: number) => (Number.isInteger(w) && (w as number) >= 0 && (w as number) <= max ? w as number : 0);
        const stand = { x: zahl(d.x, 200), z: zahl(d.z, 200), r: zahl(d.r, 1000), h: ganz(d.h, HALTUNGEN), k: ganz(d.k, 2), y: d.y === undefined ? 0 : Math.max(0, Math.min(3, zahl(d.y, 200))), s: ganz(d.s, 2) };
        if (!online(k.id)) throw new Fehler(409, 'Keine Verbindung zum Büro.'); // sonst bliebe die Figur nach dem Gehen stehen
        raum.set(k.id, stand); senden('raum', { id: k.id, ...stand, t: Date.now() }, k.id);
      }
      res.writeHead(204).end(); return;
    }
    // ---- Gemeinsames im Raum
    if (weg === 'GET /api/berichte') return json(res, 200, berichte(s));
    if (weg === 'POST /api/dinge') { dinge.schalte(await koerper(req)); senden('dinge', dinge.stand()); return json(res, 200, { ok: true }); }
    if (weg === 'POST /api/fernseher') {
      const grund = dinge.fernseher(await koerper(req), k.name); if (grund) throw new Fehler(400, grund);
      senden('dinge', dinge.stand()); return json(res, 200, { ok: true });
    }
    const td = /^\/api\/todo(?:\/(\d+))?$/.exec(pfad);
    if (td) {
      const spalte = (w: unknown) => { if (!SPALTEN.includes(w as any)) throw new Fehler(400, 'Diese Spalte gibt es nicht.'); return w as typeof SPALTEN[number]; };
      const fertig = (code = 200) => { senden('todos', todos.liste()); return json(res, code, { ok: true }); };
      if (!td[1]) {
        if (req.method !== 'POST') throw new Fehler(405, 'Nicht erlaubt.');
        const d = await koerper(req); if (todos.liste().length >= 300) throw new Fehler(409, 'Die Liste ist voll. Lösche zuerst Erledigtes.');
        todos.neu(text(d.titel, 'Der Text', 200), k.name, d.spalte === undefined ? 'geplant' : spalte(d.spalte)); return fertig(201);
      }
      const t = todos.eins(Number(td[1])); if (!t) throw new Fehler(404, 'Diese Karte gibt es nicht mehr.');
      if (req.method === 'DELETE') { todos.weg(t.id); return fertig(); }
      if (req.method !== 'PATCH') throw new Fehler(405, 'Nicht erlaubt.');
      const d = await koerper(req), notiz = typeof d.notiz === 'string' ? d.notiz.trim() : undefined;
      if (notiz !== undefined && notiz.length > 2000) throw new Fehler(400, 'Die Notiz ist zu lang (höchstens 2000 Zeichen).');
      todos.aendern(t, { ...(d.titel !== undefined && { titel: text(d.titel, 'Der Text', 200) }), ...(notiz !== undefined && { notiz }), ...(d.spalte !== undefined && { spalte: spalte(d.spalte) }), ...(d.vor !== undefined && { vor: Number.isInteger(d.vor) ? d.vor : null }) });
      return fertig();
    }
    if (weg === 'PATCH /api/ich') {
      s.kontoAussehen(k.id, aussehen((await koerper(req)).aussehen));
      senden('chefs', chefs());
      return json(res, 200, { ok: true });
    }
    if (weg === 'POST /api/notaus') {
      const an = (await koerper(req)).aktiv === true;
      if (!an) nurInhaber(k); // Stoppen dürfen beide, wieder freigeben nur der Inhaber.
      // Anhalten gilt im Portal sofort, Freigeben erst, wenn auch die Werkstatt zugestimmt hat.
      if (an) { s.wertSetzen('notaus', '1'); senden('notaus', { aktiv: true, von: k.name }); }
      try { await sim.notaus(an); } catch {
        throw new Fehler(502, an ? 'Neue Aufträge sind gesperrt, aber die Werkstatt antwortet nicht. Laufende Arbeit könnte noch weitergehen.' : 'Die Werkstatt antwortet nicht. Das Büro bleibt angehalten.');
      }
      if (!an) { s.wertSetzen('notaus', '0'); senden('notaus', { aktiv: false, von: k.name }); }
      return json(res, 200, { ok: true });
    }
    const stopp = /^\/api\/auftraege\/(\d+)\/abbruch$/.exec(pfad);
    if (stopp && req.method === 'POST') {
      await koerper(req);
      const grund = await sim.auftragAbbrechen(Number(stopp[1]), k);
      if (grund) throw new Fehler(409, grund);
      return json(res, 200, { ok: true });
    }
    const f = /^\/api\/auftraege\/(\d+)(\/freigabe)?$/.exec(pfad);
    if (f) {
      const auftrag = s.auftrag(Number(f[1]));
      if (!auftrag?.ergebnis) throw new Fehler(404, 'Zu diesem Auftrag gibt es kein Ergebnis.');
      if (!f[2] && req.method === 'GET') {
        return json(res, 200, { id: auftrag.id, titel: auftrag.titel, von: auftrag.von, freigabe: auftrag.freigabe, kosten: auftrag.kosten, ...JSON.parse(auftrag.ergebnis) });
      }
      if (f[2] && req.method === 'POST') {
        nurInhaber(k);
        const ja = (await koerper(req)).ja === true;
        if (s.auftrag(auftrag.id)!.freigabe !== 'offen') throw new Fehler(409, 'Darüber wurde schon entschieden.');
        const grund = await sim.freigeben(auftrag, k, ja);
        if (grund) throw new Fehler(409, grund);
        return json(res, 200, { ok: true });
      }
    }
    const ab = /^\/api\/agents\/(\d+)\/abbruch$/.exec(pfad);
    if (ab && req.method === 'POST') { await koerper(req); await sim.abbrechen(holeAgent(ab[1]).id, k); return json(res, 200, { ok: true }); }
    if (m && m[2] && req.method === 'GET') return json(res, 200, s.verlauf(holeAgent(m[1]).id));
    if (m && !m[2] && req.method === 'PATCH') {
      const a = holeAgent(m[1]), d = await koerper(req);
      s.agentAendern(a.id, {
        ...(d.aussehen !== undefined && { aussehen: aussehen(d.aussehen) }),
        ...(d.vorname !== undefined && { vorname: text(d.vorname, 'Der Vorname', 30) }),
        ...(d.nachname !== undefined && { nachname: text(d.nachname, 'Der Nachname', 30) }),
        ...(d.rolle !== undefined && !a.leitung && { rolle: text(d.rolle, 'Die Rolle', 30) }),
      });
      senden('agent', ansicht(s.agent(a.id)!));
      return json(res, 200, { ok: true });
    }
    if (m && !m[2] && req.method === 'DELETE') {
      nurInhaber(k);
      const a = holeAgent(m[1]);
      if (a.leitung) throw new Fehler(409, 'Der Teamleiter kann nicht entfernt werden.');
      const laufend = s.laufende().filter(x => x.agent_id === a.id).map(x => x.id);
      s.agentEntfernen(a.id);
      sim.vergessen(a.id, laufend); pcTeam.vergessen(a.id);
      senden('agent_weg', { id: a.id });
      return json(res, 200, { ok: true });
    }
    throw new Fehler(404, 'Nicht gefunden.');
  }

  const lager = new Map<string, { stand: number; roh: Buffer; gepackt: Buffer | null; marke: string }>();
  function datei(req: http.IncomingMessage, res: http.ServerResponse, pfad: string) {
    const ziel = path.join(o.oeffentlich, path.normalize(pfad));
    const typ = TYPEN[path.extname(ziel)];
    if (!ziel.startsWith(o.oeffentlich + path.sep) || !typ || !fs.existsSync(ziel)) throw new Fehler(404, 'Nicht gefunden.');
    const stand = fs.statSync(ziel).mtimeMs;
    let d = lager.get(ziel);
    if (d?.stand !== stand) {
      const roh = fs.readFileSync(ziel);
      d = { stand, roh, gepackt: typ.startsWith('font') ? null : gzipSync(roh), marke: `"${createHash('sha256').update(roh).digest('base64url').slice(0, 20)}"` };
      lager.set(ziel, d);
    }
    const kopf = { 'content-type': typ, 'cache-control': 'no-cache', etag: d!.marke, vary: 'accept-encoding' };
    if (req.headers['if-none-match'] === d!.marke) { res.writeHead(304, kopf); return res.end(); }
    const packen = d!.gepackt && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    res.writeHead(200, { ...kopf, ...(packen && { 'content-encoding': 'gzip' }) });
    res.end(packen ? d!.gepackt : d!.roh);
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader('content-security-policy',
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src https://www.youtube.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    res.setHeader('x-content-type-options', 'nosniff');
    res.setHeader('referrer-policy', 'no-referrer');
    res.setHeader('x-robots-tag', 'noindex, nofollow');
    if (!o.lokal) res.setHeader('strict-transport-security', 'max-age=31536000');
    try {
      const host = req.headers.host ?? '';
      const port = (server.address() as AddressInfo | null)?.port;
      const erlaubt = o.lokal ? [`localhost:${port}`, `127.0.0.1:${port}`] : [o.host];
      if (!erlaubt.includes(host)) throw new Fehler(421, 'Unbekannter Host.');
      // Der PC meldet sich mit eigenem Schlüssel und ohne Browser, deshalb vor der Herkunftsprüfung.
      if (req.url === '/api/pc' && req.method === 'POST') return await vomPc(req, res);
      if (req.method !== 'GET' && req.headers.origin !== `${o.lokal ? 'http' : 'https'}://${host}`) throw new Fehler(403, 'Fremde Herkunft.');

      let pfad: string;
      try { pfad = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname); } catch { throw new Fehler(400, 'Ungültige Adresse.'); }
      if (pfad === '/api/login' && req.method === 'POST') return await anmelden(req, res);
      if (pfad === '/api/einloesen' && req.method === 'POST' && o.lokal) return await einloesen(req, res);

      const t = token(req), k = t ? s.sitzung(t) : null;
      if (pfad.startsWith('/api/')) {
        if (!k) throw new Fehler(401, 'Bitte anmelden.');
        return await api(req, res, pfad, k);
      }
      if (req.method !== 'GET') throw new Fehler(405, 'Nicht erlaubt.');
      if (pfad === '/login') return datei(req, res, '/login.html');
      if (!k && !OEFFENTLICH.has(pfad)) { res.writeHead(302, { location: '/login' }); return res.end(); }
      return datei(req, res, pfad === '/' ? '/index.html' : pfad);
    } catch (e) {
      if (res.headersSent) return res.end();
      if (e instanceof Fehler) return json(res, e.code, { fehler: e.message });
      console.error(e);
      return json(res, 500, { fehler: 'Interner Fehler.' });
    }
  });

  return {
    server, sim,
    beenden: () => new Promise<void>(fertig => {
      clearInterval(uhr); clearInterval(puls); sim.beenden();
      for (const st of stroeme) st.res.end();
      server.close(() => fertig());
      server.closeAllConnections();
    }),
  };
}
