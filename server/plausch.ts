// Kurze Antworten der Agents ohne KI: Sie erzählen nur, was das Büro wirklich weiß. Passt nichts, sagen sie das ehrlich.
import type { Agent, Auftrag, Speicher } from './speicher.ts';

const wahl = (l: string[], n: number) => l[n % l.length]!;
export interface Lage { hinweis: string; einsatz: string; wer: string }
/** gibt null zurück, wenn die Frage echtes Nachdenken braucht. */
export function plausch(s: Speicher, a: Agent, frage: string, l: Lage): string | null {
  const t = frage.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim(), hat = (r: RegExp) => r.test(t), n = Math.floor(Date.now() / 1000) + a.id;
  const lauf = a.auftrag_id != null ? s.auftrag(a.auftrag_id) : null, offen: Auftrag[] = a.leitung ? s.aktive() : s.offene(a.id), kurz = (x: string) => (x.length > 90 ? `${x.slice(0, 87).trimEnd()}…` : x);
  if (hat(/\b(danke|dankeschön|super gemacht|gut gemacht|klasse|stark)\b/)) return wahl(['Gern geschehen!', 'Freut mich, danke!', 'Immer gern.'], n);
  if (hat(/\b(wer bist du|wie hei(ß|ss)t du|dein name|was machst du hier|deine (rolle|aufgabe))\b/)) return `Ich bin ${a.vorname} ${a.nachname}, ${a.leitung ? 'Teamleitung' : `im Team für ${a.rolle}`}.`;
  if (hat(/\b(woran|was machst|was tust|arbeitest|status|stand|wie weit|fortschritt|beschäftigt|läuft gerade|fertig)\b/) || (a.leitung && hat(/\b(auftr(ag|äge)|team|offen|anstehen|ansteht)\b/))) {
    const jetzt = l.einsatz || (a.status === 'arbeitet' && lauf ? `Ich bin an „${kurz(lauf.titel)}“, Schritt ${Math.min(a.schritt_nr + 1, Math.max(1, a.schritte.length))} von ${Math.max(1, a.schritte.length)}.` : a.status === 'fertig' && lauf ? `„${kurz(lauf.titel)}“ ist fertig.` : a.status === 'fehler' ? `Bei mir klemmt es${a.hinweis ? `: ${a.hinweis}` : '.'}` : '');
    if (a.leitung) { const nichtFrei = s.agents().filter(x => !x.leitung && x.status === 'arbeitet').length; return `${offen.length ? `${offen.length === 1 ? 'Ein Auftrag ist' : `${offen.length} Aufträge sind`} offen, zuletzt „${kurz(offen.at(-1)!.titel)}“.` : 'Gerade ist kein Auftrag offen.'} ${nichtFrei ? `${nichtFrei} aus dem Team ${nichtFrei === 1 ? 'arbeitet' : 'arbeiten'}.` : 'Das Team hat Zeit.'}`; }
    return `${jetzt || 'Gerade habe ich nichts zu tun.'}${offen.length ? ` Danach ${offen.length === 1 ? 'wartet noch eine Aufgabe' : `warten noch ${offen.length} Aufgaben`} auf mich.` : ''}`;
  }
  if (hat(/\bwie geht( es|s)?\b|\balles (gut|klar)\b|\bna wie\b/)) return a.status === 'fehler' ? 'Geht so, bei mir klemmt gerade etwas.' : wahl(['Gut, danke! Und dir?', 'Bestens, der Kaffee ist frisch.', 'Alles gut hier oben. Schöner Blick auf den Rhein.'], n);
  if (hat(/\b(kaffee|pause|mittag|essen)\b/)) return wahl(['Kaffee klingt gut, ich komme mit zur Bar.', 'Eine kurze Pause schadet nie.'], n);
  if (hat(/\b(witz|lustig|lachen)\b/)) return wahl(['Warum fährt der Bus nie zu spät ins Büro? Weil er schon vorher abgebogen ist.', 'Ich kenne einen guten Witz über den Rheinturm. Der ist aber ziemlich hoch.', 'Was macht ein Skateboard im Büro? Es bringt alles ins Rollen.'], n);
  if (hat(/\b(tschüss|tschüß|ciao|bis (später|dann|morgen)|schönen (abend|feierabend))\b/)) return wahl(['Bis später!', 'Tschüss, mach es gut!'], n);
  if (hat(/^(hallo|hi|hey|moin|guten (morgen|tag|abend)|servus|na)\b/) && t.split(' ').length <= 5) return `${wahl(['Hallo', 'Moin', 'Hey'], n)} ${l.wer}! ${a.status === 'arbeitet' || l.einsatz ? 'Ich bin gerade mitten in der Arbeit, frag ruhig.' : 'Was steht an?'}`;
  return null;
}
export const RATLOS = 'Darauf kann ich nur mit angeschlossener KI richtig antworten. Soll ich etwas erledigen, dann setz den Haken bei „Als Auftrag“.';
