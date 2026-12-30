// Alle Datenbankzugriffe des Büros. Die Datei gehört nur zum Portal, nicht zum Spiel.
import { DatabaseSync } from 'node:sqlite';
import { tokenHash, neuesToken } from './auth.ts';
import type { Aussehen } from './aussehen.ts';

export type Status = 'arbeitet' | 'wartet' | 'fertig' | 'fehler';
export type DiffZeile = [' ' | '+' | '-' | '@', string]; // @ = Dateiname
export type KontoRolle = 'inhaber' | 'partner';

export interface Konto {
  id: number; login: string; name: string; rolle: KontoRolle; passwort: string;
  totp: string | null; totp_schritt: number; test: number; aussehen: Aussehen;
}
export interface Agent {
  id: number; leitung: number; vorname: string; nachname: string; herkunft: string; rolle: string;
  aussehen: Aussehen; status: Status; auftrag_id: number | null; schritt_nr: number;
  schritte: string[]; datei: string; diff: DiffZeile[]; hinweis: string;
}
export interface Auftrag {
  id: number; titel: string; von: string; agent_id: number | null;
  status: 'offen' | 'laeuft' | 'fertig' | 'fehler'; erstellt: number;
  nur_lesen: number; freigabe: '' | 'offen' | 'uebernommen' | 'verworfen'; ergebnis: string; kosten: number;
  /** „auftrag“ kommt von den Chefs. Alles andere sind Läufe einzelner Agents, die zu einem Auftrag gehören können. */
  art: 'auftrag' | 'plan' | 'arbeit' | 'pruefung' | 'gespraech' | 'selbst'; gruppe: number | null;
  text: string; dateien: string[]; nach: number[]; runde: number; bericht: string; warum: string;
  /** Der Inhaber hat dem Start zugestimmt. Eigene Aufträge brauchen das nicht. */
  bestaetigt: number;
  /** Bei Rückfragen aus dem Team: „Lauf:Frage“, wohin die Antwort geht. */
  antwort: string;
}
export interface Ergebnis {
  zweig: string; dateien: { art: string; pfad: string }[]; diff: DiffZeile[]; gekuerzt: boolean;
  /** Fehlermeldung der Bauprobe, leer = erfolgreich. */
  bau?: string; pruefung?: { ok: boolean; bericht: string };
}
export interface Nachricht {
  id: number; zeit: number; von_typ: 'konto' | 'agent'; von_id: number; von_name: string;
  an_id: number | null; an_name: string; text: string; auftrag_id: number | null;
}

const SCHEMA = `
create table if not exists konten(
  id integer primary key, login text unique not null, name text not null,
  rolle text unique not null check(rolle in ('inhaber','partner')),
  passwort text not null, totp text, totp_schritt integer not null default 0,
  test integer not null default 0, aussehen text not null);
create table if not exists sitzungen(
  token text primary key, konto_id integer not null references konten(id) on delete cascade, ablauf integer not null);
create table if not exists auftraege(
  id integer primary key autoincrement, titel text not null, von text not null, agent_id integer,
  status text not null default 'offen', erstellt integer not null);
create table if not exists agents(
  id integer primary key autoincrement, leitung integer not null default 0,
  vorname text not null, nachname text not null, herkunft text not null, rolle text not null,
  aussehen text not null, status text not null default 'wartet', auftrag_id integer,
  schritt_nr integer not null default 0, schritte text not null default '[]',
  datei text not null default '', diff text not null default '[]', hinweis text not null default '',
  entfernt integer not null default 0);
create table if not exists nachrichten(
  id integer primary key autoincrement, zeit integer not null, von_typ text not null, von_id integer not null,
  von_name text not null, an_id integer, an_name text not null, text text not null, auftrag_id integer);
create table if not exists verlauf(
  id integer primary key autoincrement, agent_id integer not null, zeit integer not null, art text not null, text text not null);
create index if not exists verlauf_agent on verlauf(agent_id, id);
create table if not exists einstellungen(schluessel text primary key, wert text not null);
create table if not exists buchungen(
  id integer primary key autoincrement, zeit integer not null, tag text not null, lauf integer, gruppe integer,
  agent integer, von text not null, betrag real not null);
create index if not exists buchungen_tag on buchungen(tag);
`;

const AGENT_FELDER = ['vorname', 'nachname', 'herkunft', 'rolle', 'aussehen', 'status', 'auftrag_id',
  'schritt_nr', 'schritte', 'datei', 'diff', 'hinweis'] as const;
const JSON_FELDER = new Set(['aussehen', 'schritte', 'diff']);
const AUFTRAG_FELDER = ['status', 'agent_id', 'freigabe', 'kosten', 'text', 'runde', 'bericht', 'warum', 'bestaetigt'] as const;

const TAG = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' });
/** Kalendertag in Düsseldorf, zum Beispiel 2026-12-30. */
export const kalendertag = (zeit: number) => TAG.format(zeit);

export class Speicher {
  db: DatabaseSync;

  constructor(pfad: string) {
    this.db = new DatabaseSync(pfad);
    this.db.exec('pragma journal_mode = wal; pragma foreign_keys = on;');
    this.db.exec(SCHEMA);
    // Ab Stufe 2: Gespräche, Freigaben und Kosten je Auftrag.
    const da = new Set(this.alle('pragma table_info(auftraege)').map(s => s.name));
    // Ab Stufe 3: Aufträge bestehen aus Plan, Aufgaben und Prüfung.
    const leer = "text not null default ''", null0 = 'integer not null default 0', liste = "text not null default '[]'";
    for (const [name, art] of [['nur_lesen', null0], ['freigabe', leer], ['ergebnis', leer], ['kosten', 'real not null default 0'],
      ['art', leer], ['gruppe', 'integer'], ['text', leer], ['dateien', liste], ['nach', liste], ['runde', null0], ['bericht', leer], ['warum', leer], ['antwort', leer], ['bestaetigt', null0]]) {
      if (!da.has(name)) this.db.exec(`alter table auftraege add column ${name} ${art}`);
    }
    this.db.exec("update auftraege set art = case when nur_lesen = 1 then 'gespraech' else 'auftrag' end where art = ''");
    this.db.exec('create index if not exists auftraege_gruppe on auftraege(gruppe)');
  }
  schliessen() { this.db.close(); }
  private alle(sql: string, ...w: any[]): any[] { return this.db.prepare(sql).all(...w); }
  private eins(sql: string, ...w: any[]): any { return this.db.prepare(sql).get(...w); }
  private tu(sql: string, ...w: any[]) { return this.db.prepare(sql).run(...w); }

  // ---- Konten und Sitzungen
  private konto(z: any): Konto | null { return z ? { ...z, aussehen: JSON.parse(z.aussehen) } : null; }
  konten(): Konto[] { return this.alle('select * from konten order by rolle').map(z => this.konto(z)!); }
  /** Der Anmeldename gilt, ersatzweise der angezeigte Name, wenn er eindeutig ist. */
  kontoLogin(login: string) {
    const l = login.trim().toLowerCase(), namen = this.konten().filter(k => k.name.toLowerCase() === l);
    return this.konto(this.eins('select * from konten where login = ?', l)) ?? (namen.length === 1 ? namen[0] : undefined);
  }

  /** Genau zwei Konten: je Rolle eines. Ein erneutes Anlegen ersetzt das bisherige und meldet es überall ab. */
  kontoSetzen(k: { login: string; name: string; rolle: KontoRolle; passwort: string; totp: string | null; test: boolean; aussehen: Aussehen }) {
    this.tu(`insert into konten(login,name,rolle,passwort,totp,test,aussehen) values (?,?,?,?,?,?,?)
      on conflict(rolle) do update set login=excluded.login, name=excluded.name, passwort=excluded.passwort,
      totp=excluded.totp, totp_schritt=0, test=excluded.test`,
      k.login.toLowerCase(), k.name, k.rolle, k.passwort, k.totp, k.test ? 1 : 0, JSON.stringify(k.aussehen));
    this.tu('delete from sitzungen where konto_id = (select id from konten where rolle = ?)', k.rolle);
  }
  /** Eigenes Passwort. Alle bisherigen Anmeldungen dieses Kontos enden damit. */
  kontoPasswort(id: number, passwort: string) {
    this.tu('update konten set passwort = ?, test = 0 where id = ?', passwort, id);
    this.tu('delete from sitzungen where konto_id = ?', id);
  }
  kontoAussehen(id: number, a: Aussehen) { this.tu('update konten set aussehen = ? where id = ?', JSON.stringify(a), id); }
  totpBenutzt(id: number, schritt: number) { this.tu('update konten set totp_schritt = ? where id = ?', schritt, id); }

  sitzungNeu(kontoId: number, dauerMs: number): string {
    const token = neuesToken();
    this.tu('delete from sitzungen where ablauf < ?', Date.now());
    this.tu('insert into sitzungen values (?,?,?)', tokenHash(token), kontoId, Date.now() + dauerMs);
    return token;
  }
  sitzung(token: string): Konto | null {
    return this.konto(this.eins(`select k.* from sitzungen s join konten k on k.id = s.konto_id
      where s.token = ? and s.ablauf > ?`, tokenHash(token), Date.now()));
  }
  sitzungEnde(token: string) { this.tu('delete from sitzungen where token = ?', tokenHash(token)); }

  // ---- Agents
  private agentAus(z: any): Agent | null {
    return z ? { ...z, aussehen: JSON.parse(z.aussehen), schritte: JSON.parse(z.schritte), diff: JSON.parse(z.diff) } : null;
  }
  agents(): Agent[] { return this.alle('select * from agents where entfernt = 0 order by leitung desc, id').map(z => this.agentAus(z)!); }
  agent(id: number) { return this.agentAus(this.eins('select * from agents where id = ? and entfernt = 0', id)); }
  leitung(): Agent { return this.agentAus(this.eins('select * from agents where leitung = 1 and entfernt = 0'))!; }
  agentNeu(a: { leitung?: boolean; vorname: string; nachname: string; herkunft: string; rolle: string; aussehen: Aussehen }): Agent {
    const r = this.tu('insert into agents(leitung,vorname,nachname,herkunft,rolle,aussehen) values (?,?,?,?,?,?)',
      a.leitung ? 1 : 0, a.vorname, a.nachname, a.herkunft, a.rolle, JSON.stringify(a.aussehen));
    return this.agent(Number(r.lastInsertRowid))!;
  }
  agentAendern(id: number, neu: Partial<Agent>): Agent {
    const felder = AGENT_FELDER.filter(f => neu[f] !== undefined);
    if (felder.length) {
      this.tu(`update agents set ${felder.map(f => `${f} = ?`).join(', ')} where id = ?`,
        ...felder.map(f => (JSON_FELDER.has(f) ? JSON.stringify(neu[f]) : neu[f])), id);
    }
    return this.agent(id)!;
  }
  /** Der Agent wird nur ausgeblendet. Offene Aufträge gehen zurück in die Warteschlange. */
  agentEntfernen(id: number) {
    this.tu("update auftraege set status = 'fehler' where agent_id = ? and nur_lesen = 1 and status in ('offen','laeuft')", id);
    this.tu("update auftraege set agent_id = null, status = 'offen' where agent_id = ? and status in ('offen','laeuft')", id);
    this.tu("update agents set entfernt = 1, status = 'wartet', auftrag_id = null, datei = '' where id = ? and leitung = 0", id);
  }

  // ---- Aufträge
  private auftragAus(z: any): Auftrag | null { return z ? { ...z, dateien: JSON.parse(z.dateien), nach: JSON.parse(z.nach) } : null; }
  private auftraegeAus(sql: string, ...w: any[]): Auftrag[] { return this.alle(sql, ...w).map(z => this.auftragAus(z)!); }
  auftragNeu(titel: string, von: string, agentId: number | null, d: Partial<Pick<Auftrag, 'art' | 'gruppe' | 'text' | 'dateien' | 'nach' | 'antwort' | 'runde'>> = {}): Auftrag {
    const art = d.art ?? 'auftrag';
    const r = this.tu('insert into auftraege(titel,von,agent_id,erstellt,nur_lesen,art,gruppe,text,dateien,nach,antwort,runde) values (?,?,?,?,?,?,?,?,?,?,?,?)',
      titel, von, agentId, Date.now(), art === 'auftrag' || art === 'arbeit' ? 0 : 1, art, d.gruppe ?? null, d.text ?? titel, JSON.stringify(d.dateien ?? []), JSON.stringify(d.nach ?? []), d.antwort ?? '', d.runde ?? 0);
    return this.auftrag(Number(r.lastInsertRowid))!;
  }
  auftrag(id: number | null): Auftrag | null { return id == null ? null : this.auftragAus(this.eins('select * from auftraege where id = ?', id)); }
  auftragAendern(id: number, neu: Partial<Auftrag>) {
    const felder = AUFTRAG_FELDER.filter(f => neu[f] !== undefined);
    if (felder.length) this.tu(`update auftraege set ${felder.map(f => `${f} = ?`).join(', ')} where id = ?`, ...felder.map(f => neu[f]), id);
  }
  /** Alles, was zu einem Auftrag gehört: Pläne, Aufgaben, Prüfungen. */
  kinder(gruppe: number, art?: Auftrag['art']): Auftrag[] {
    return art ? this.auftraegeAus('select * from auftraege where gruppe = ? and art = ? order by id', gruppe, art) : this.auftraegeAus('select * from auftraege where gruppe = ? order by id', gruppe);
  }
  /** Aufträge der Chefs, die noch nicht abgeschlossen sind. */
  aktive(): Auftrag[] { return this.auftraegeAus("select * from auftraege where art = 'auftrag' and status in ('offen','laeuft') order by id"); }
  /** Für die Übersicht: alles Offene und die letzten abgeschlossenen, neueste zuerst. */
  uebersicht(anzahl = 6): Auftrag[] {
    return this.auftraegeAus(`select * from auftraege where art = 'auftrag' and (status in ('offen','laeuft') or freigabe = 'offen'
      or id in (select id from auftraege where art = 'auftrag' order by id desc limit ?)) order by id desc`, anzahl);
  }
  auftragStatus(id: number, status: Auftrag['status'], agentId: number | null) {
    this.tu('update auftraege set status = ?, agent_id = ? where id = ?', status, agentId, id);
  }
  naechsterAuftrag(agentId: number): Auftrag | null {
    return this.auftragAus(this.eins(`select * from auftraege where status = 'offen' and (agent_id = ? or agent_id is null)
      order by agent_id is null, id limit 1`, agentId));
  }
  offene(agentId: number): Auftrag[] { return this.auftraegeAus("select * from auftraege where status = 'offen' and nur_lesen = 0 and agent_id = ? order by id", agentId); }
  /** Läufe einzelner Agents, die auf ihren Start warten. */
  wartende(): Auftrag[] { return this.auftraegeAus("select * from auftraege where status = 'offen' and art not in ('auftrag','selbst') order by id"); }
  laufende(): Auftrag[] { return this.auftraegeAus("select * from auftraege where status = 'laeuft' and art not in ('auftrag','selbst') order by id"); }
  /** Entfernt einen Lauf, der nie begonnen hat. */
  laufWeg(id: number) { this.tu("delete from auftraege where id = ? and art <> 'auftrag'", id); }
  freigaben(): Auftrag[] { return this.auftraegeAus("select * from auftraege where freigabe = 'offen' order by id"); }
  auftragErgebnis(id: number, d: { freigabe?: Auftrag['freigabe']; ergebnis?: Ergebnis; kosten?: number }) {
    if (d.freigabe !== undefined) this.tu('update auftraege set freigabe = ? where id = ?', d.freigabe, id);
    if (d.ergebnis !== undefined) this.tu('update auftraege set ergebnis = ? where id = ?', JSON.stringify(d.ergebnis), id);
    if (d.kosten !== undefined) this.tu('update auftraege set kosten = ? where id = ?', d.kosten, id);
  }

  // ---- Kosten
  buche(b: { lauf: number | null; gruppe: number | null; agent: number | null; von: string; betrag: number; zeit?: number }) {
    const zeit = b.zeit ?? Date.now();
    this.tu('insert into buchungen(zeit,tag,lauf,gruppe,agent,von,betrag) values (?,?,?,?,?,?,?)', zeit, kalendertag(zeit), b.lauf, b.gruppe, b.agent, b.von, b.betrag);
  }
  /** Die letzten 30 Tage und wofür das Geld in diesem Monat ausgegeben wurde. */
  kostenBericht(jetzt = Date.now()) {
    const monat = `${kalendertag(jetzt).slice(0, 7)}-%`;
    const je = new Map(this.alle('select tag, sum(betrag) b from buchungen where tag > ? group by tag', kalendertag(jetzt - 30 * 86400_000)).map(z => [z.tag, z.b]));
    const tage = Array.from({ length: 30 }, (_, i) => { const tag = kalendertag(jetzt - (29 - i) * 86400_000); return { tag, betrag: Number(je.get(tag) ?? 0) }; });
    return {
      tage,
      personen: this.alle('select von name, sum(betrag) betrag from buchungen where tag like ? group by von order by betrag desc', monat),
      agents: this.alle(`select coalesce(a.vorname || ' ' || a.nachname, 'Nicht zugeordnet') name, a.rolle, sum(b.betrag) betrag from buchungen b
        left join agents a on a.id = b.agent where b.tag like ? group by b.agent order by betrag desc`, monat),
      auftraege: this.alle(`select g.id, g.titel, sum(b.betrag) betrag from buchungen b join auftraege g on g.id = b.gruppe
        where b.tag like ? group by g.id order by betrag desc limit 8`, monat),
    };
  }

  // ---- Chat und Verlauf
  nachrichtNeu(n: Omit<Nachricht, 'id' | 'zeit'>): Nachricht {
    const r = this.tu(`insert into nachrichten(zeit,von_typ,von_id,von_name,an_id,an_name,text,auftrag_id) values (?,?,?,?,?,?,?,?)`,
      Date.now(), n.von_typ, n.von_id, n.von_name, n.an_id, n.an_name, n.text, n.auftrag_id);
    const id = Number(r.lastInsertRowid);
    if (id % 100 === 0) this.tu("delete from nachrichten where von_typ = 'agent' and id < ?", id - 1000);
    return this.eins('select * from nachrichten where id = ?', id);
  }
  nachrichten(anzahl = 120): Nachricht[] {
    return this.alle('select * from nachrichten order by id desc limit ?', anzahl).reverse();
  }
  verlaufNeu(agentId: number, art: string, text: string) {
    const zeit = Date.now();
    const r = this.tu('insert into verlauf(agent_id,zeit,art,text) values (?,?,?,?)', agentId, zeit, art, text);
    const id = Number(r.lastInsertRowid);
    if (id % 200 === 0) this.tu('delete from verlauf where id < ?', id - 4000);
    return { id, agent_id: agentId, zeit, art, text };
  }
  verlauf(agentId: number, anzahl = 40) {
    return this.alle('select * from verlauf where agent_id = ? order by id desc limit ?', agentId, anzahl);
  }

  // ---- Einstellungen
  wert(schluessel: string, sonst: string): string {
    return this.eins('select wert from einstellungen where schluessel = ?', schluessel)?.wert ?? sonst;
  }
  wertSetzen(schluessel: string, wert: string) {
    this.tu('insert into einstellungen values (?,?) on conflict(schluessel) do update set wert = excluded.wert', schluessel, wert);
  }
}
