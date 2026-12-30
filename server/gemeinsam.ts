// Was beide Chefs im Büro gemeinsam nutzen: To-do-Liste, Berichte im Regal, Fernseher, Licht und Klimaanlage.
// Nichts davon geht an Claude.
import type { Auftrag, Ergebnis, Speicher } from './speicher.ts';

// ---------------------------------------------------------------- To-do-Liste
export const SPALTEN = ['geplant', 'arbeit', 'erledigt'] as const;
export interface Todo { id: number; titel: string; notiz: string; spalte: typeof SPALTEN[number]; rang: number; von: string; erstellt: number; geaendert: number }

export class Todos {
  s: Speicher;
  constructor(s: Speicher) {
    this.s = s;
    s.db.exec(`create table if not exists todos(id integer primary key autoincrement, titel text not null, notiz text not null default '',
      spalte text not null default 'geplant' check(spalte in ('geplant','arbeit','erledigt')), rang real not null, von text not null, erstellt integer not null, geaendert integer not null)`);
  }
  liste(): Todo[] { return this.s.db.prepare('select * from todos order by rang, id').all() as unknown as Todo[]; }
  eins(id: number): Todo | undefined { return this.s.db.prepare('select * from todos where id = ?').get(id) as unknown as Todo | undefined; }
  neu(titel: string, von: string, spalte: Todo['spalte'] = 'geplant'): Todo {
    const zeit = Date.now(), rang = Number((this.s.db.prepare('select min(rang) r from todos where spalte = ?').get(spalte) as any).r ?? 0) - 1;
    const r = this.s.db.prepare('insert into todos(titel,spalte,rang,von,erstellt,geaendert) values (?,?,?,?,?,?)').run(titel, spalte, rang, von, zeit, zeit);
    return this.eins(Number(r.lastInsertRowid))!;
  }
  /** vor: vor welche Karte sie rückt, null heißt ans Ende der Spalte. */
  aendern(t: Todo, d: { titel?: string; notiz?: string; spalte?: Todo['spalte']; vor?: number | null }) {
    let { rang } = t; const spalte = d.spalte ?? t.spalte;
    if (d.vor !== undefined || spalte !== t.spalte) {
      const l = this.liste().filter(x => x.spalte === spalte && x.id !== t.id), i = d.vor == null ? -1 : l.findIndex(x => x.id === d.vor);
      const nach = i < 0 ? undefined : l[i], davor = i < 0 ? l.at(-1) : l[i - 1];
      rang = nach && davor ? (nach.rang + davor.rang) / 2 : nach ? nach.rang - 1 : davor ? davor.rang + 1 : 0;
    }
    this.s.db.prepare('update todos set titel = ?, notiz = ?, spalte = ?, rang = ?, geaendert = ? where id = ?').run(d.titel ?? t.titel, d.notiz ?? t.notiz, spalte, rang, Date.now(), t.id);
  }
  weg(id: number) { return this.s.db.prepare('delete from todos where id = ?').run(id).changes > 0; }
}

// ---------------------------------------------------------------- Berichte
/** Jeder Bericht zu einem Auftrag, neueste zuerst: was jemand selbst erledigt hat oder was das Team geprüft hat. */
export function berichte(s: Speicher) {
  const z = s.db.prepare(`select g.id, g.titel, g.von, g.text, g.freigabe, g.ergebnis, g.erstellt, coalesce((select k.bericht from auftraege k where k.gruppe = g.id and k.art = 'selbst' and k.bericht <> '' order by k.id desc limit 1), '') selbst,
    (select max(n.zeit) from nachrichten n where n.auftrag_id = g.id) zeit from auftraege g where g.art = 'auftrag' order by g.id desc`).all() as any[];
  return z.flatMap(g => {
    let e: Ergebnis | null = null; try { e = g.ergebnis ? JSON.parse(g.ergebnis) : null; } catch { /* unvollständig */ }
    const bericht = String(g.selbst || e?.pruefung?.bericht || '');
    if (!bericht) return [];
    return [{ id: g.id as number, titel: g.titel as string, wunsch: g.text === g.titel ? '' : String(g.text), von: g.von as string, zeit: Number(g.zeit ?? g.erstellt), bericht, freigabe: g.freigabe as Auftrag['freigabe'], dateien: (e?.dateien ?? []).slice(0, 40).map(d => d.pfad) }];
  });
}

// ---------------------------------------------------------------- Dinge im Raum. Nur im Arbeitsspeicher.
export interface Film { id: string; liste: string; pos: number; seit: number; laeuft: boolean; von: string; nr: number }
/** Zieht die Kennung aus einem YouTube-Link. Andere Adressen werden abgelehnt. */
export function youtube(link: unknown): { id: string; liste: string; ab: number } | null {
  const t = String(link ?? '').trim(); if (/^[\w-]{11}$/.test(t)) return { id: t, liste: '', ab: 0 };
  let u: URL; try { u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); } catch { return null; }
  const wirt = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), teile = u.pathname.split('/').filter(Boolean);
  if (!['youtube.com', 'youtu.be', 'youtube-nocookie.com'].includes(wirt)) return null;
  const id = wirt === 'youtu.be' ? teile[0] : u.searchParams.get('v') ?? (['shorts', 'live', 'embed', 'v'].includes(teile[0] ?? '') ? teile[1] : ''), liste = u.searchParams.get('list') ?? '';
  if (!/^[\w-]{11}$/.test(id ?? '')) return null;
  const z = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(u.searchParams.get('t') ?? u.searchParams.get('start') ?? '');
  return { id: id!, liste: /^[\w-]{10,64}$/.test(liste) ? liste : '', ab: z ? Math.min(86_400, Number(z[1] ?? 0) * 3600 + Number(z[2] ?? 0) * 60 + Number(z[3] ?? 0)) : 0 };
}
export class Dinge {
  licht = true; klima = false; tv: Film | null = null; private nr = 0;
  stand() { return { licht: this.licht, klima: this.klima, tv: this.tv, jetzt: Date.now() }; }
  schalte(d: { licht?: unknown; klima?: unknown }) { if (typeof d.licht === 'boolean') this.licht = d.licht; if (typeof d.klima === 'boolean') this.klima = d.klima; }
  /** Gibt einen Grund zurück, wenn es nicht geht. */
  fernseher(d: Record<string, any>, von: string): string | null {
    if (d.aus === true) { this.tv = null; return null; }
    if (d.link !== undefined) {
      const v = youtube(d.link); if (!v) return 'Das ist kein YouTube-Link.';
      this.tv = { id: v.id, liste: v.liste, pos: v.ab, seit: Date.now(), laeuft: true, von, nr: ++this.nr }; return null;
    }
    if (!this.tv || d.nr !== this.tv.nr) return 'Dieses Video läuft nicht mehr.';
    if (typeof d.pos !== 'number' || !Number.isFinite(d.pos) || d.pos < 0 || d.pos > 200_000 || typeof d.laeuft !== 'boolean') return 'Ungültige Angabe.';
    Object.assign(this.tv, { pos: d.pos, laeuft: d.laeuft, seit: Date.now() }); return null;
  }
}
