// Agents, die gerade als Subagents in Claude auf dem PC des Inhabers arbeiten. Nur im Arbeitsspeicher und nur grobe
// Angaben wie bei den Sitzungen: Tätigkeit und Dateiname. In der Datenbank bleibt der Zustand der Agents unberührt.
import { TUT, dateiname } from './sitzungen.ts';
import type { Agent } from './speicher.ts';

const STILL_MS = 12 * 60_000, FERTIG_MS = 10 * 60_000;
const UMLAUT: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', ı: 'i', ł: 'l', ø: 'o', æ: 'ae', đ: 'd' };

/** Unter diesem Namen kennt Claude den Agent, zum Beispiel „buero-lena-schmidt“. Gleiche Namen bekommen ihre Nummer dazu. */
export function kennungen(agents: Agent[]): Map<number, string> {
  const roh = agents.map(a => `${a.vorname} ${a.nachname}`.toLowerCase().replace(/[äöüßıłøæđ]/g, z => UMLAUT[z]).normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40));
  return new Map(agents.map((a, i) => [a.id, `buero-${!roh[i] ? a.id : roh.filter(x => x === roh[i]).length > 1 ? `${roh[i]}-${a.id}` : roh[i]}`]));
}

export interface Einsatz { helfer: string; sitzung: string; agent: number; tut: string; datei: string; auftrag: number | null; aktiv: boolean; zeit: number }

export class PcTeam {
  private alle = new Map<string, Einsatz>();
  private neu: (agent: number) => void;
  constructor(neu: (agent: number) => void) { this.neu = neu; }

  /** Nimmt eine Meldung an. Rückgabe: was im Verlauf des Agents stehen soll, null = nichts Neues, false = ungültig. */
  melde(d: Record<string, any>, agent: number, auftrag: number | null): { art: string; text: string } | null | false {
    const helfer = String(d.helfer ?? ''), sitzung = String(d.sitzung ?? ''), tut = String(d.tut ?? '');
    if (!/^[a-f0-9]{16}$/.test(helfer) || !/^[a-f0-9]{16}$/.test(sitzung) || !Object.hasOwn(TUT, tut)) return false;
    const vorher = this.alle.get(helfer), beginn = d.phase === 'beginn', ende = d.phase === 'ende';
    // Die Meldungen überholen sich manchmal. Nach dem Ende zählt nur noch ein neuer Beginn.
    if (vorher && !vorher.aktiv && !beginn) return null;
    if (ende && !vorher) return null;
    const e: Einsatz = { helfer, sitzung, agent, tut: beginn ? TUT.denkt : TUT[tut], datei: beginn || ende ? '' : dateiname(d.datei), auftrag, aktiv: !ende, zeit: Date.now() };
    this.alle.set(helfer, e);
    if (this.alle.size > 60) this.alle.delete([...this.alle.values()].sort((a, b) => a.zeit - b.zeit)[0].helfer);
    this.neu(agent);
    const fuer = auftrag ? ` (Auftrag #${auftrag})` : '';
    if (ende) return { art: 'fertig', text: `In Claude fertig${fuer}` };
    if (beginn || !vorher) return { art: 'info', text: `Arbeitet jetzt in Claude${fuer}` };
    const text = zeile(e);
    return text === zeile(vorher) ? null : { art: 'schritt', text };
  }
  /** Der neueste laufende Einsatz, sonst der zuletzt beendete. */
  einsatz(agent: number): Einsatz | undefined {
    return [...this.alle.values()].filter(e => e.agent === agent).sort((a, b) => Number(b.aktiv) - Number(a.aktiv) || b.zeit - a.zeit)[0];
  }
  sitzungEnde(sitzung: string) { this.weg(e => e.sitzung === sitzung && e.aktiv); }
  vergessen(agent: number) { this.weg(e => e.agent === agent); }
  aufraeumen(jetzt = Date.now()) { this.weg(e => jetzt - e.zeit > (e.aktiv ? STILL_MS : FERTIG_MS)); }
  private weg(welche: (e: Einsatz) => boolean) {
    const l = [...this.alle.values()].filter(welche);
    for (const e of l) this.alle.delete(e.helfer);
    for (const id of new Set(l.map(e => e.agent))) this.neu(id);
  }
}

const zeile = (e: Einsatz) => (e.datei ? `${e.tut} ${e.datei}` : e.tut);
/** Was auf dem Schild am Schreibtisch steht. */
export function schild(e: Einsatz): string {
  const wo = e.auftrag ? `Auftrag #${e.auftrag} in Claude` : 'In Claude', kurz = e.datei.split('/').pop();
  return e.aktiv ? `${wo}: ${e.tut[0].toLowerCase()}${e.tut.slice(1)}${kurz ? ` ${kurz}` : ''}` : `${wo} fertig`;
}
