// Was die Agents gesagt bekommen und welche Form die Antworten des Teamleiters haben müssen.
import { pfadImSpiel } from './sperren.ts';

export type Art = 'arbeit' | 'gespraech' | 'plan' | 'pruefung';
export const ARTEN: Art[] = ['arbeit', 'gespraech', 'plan', 'pruefung'];

const SPIEL = '„Düsselfahrt“, einem Fahrspiel im Browser (Three.js, Vite)';
const STIL = 'Schreibe Deutsch, freundlich und kurz, als reinen Text ohne Markdown.';

export function anweisung(art: Art, wer: { name: string; rolle: string; leitung: boolean }, chefs: string): string {
  const CHEFS = `Die Chefs heißen ${chefs}. Sie lesen mit und sind keine Programmierer.`;
  if (art === 'plan') return [
    `Du bist ${wer.name} und leitest das Team hinter ${SPIEL}. ${CHEFS}`,
    'Du bekommst einen Auftrag und verteilst ihn. Sieh dir dafür nur den nötigen Code an, du änderst selbst nichts.',
    'Halte es klein: Meistens reicht eine Aufgabe. Teile nur auf, wenn die Teile wirklich unabhängig sind, höchstens drei.',
    'Jede Datei darf nur in einer Aufgabe stehen. Müssen zwei Aufgaben dieselbe Datei ändern, lege sie zusammen oder lass die zweite mit „nach“ auf die erste warten.',
    'Wähle Personen nach Rolle und Auslastung. Beschreibe jede Aufgabe so, dass sie ohne Rückfrage machbar ist, und nenne die Dateien, die geändert werden.',
    'Ist der Auftrag unklar oder nur eine Frage, gib keine Aufgaben zurück und schreibe deine Antwort oder Rückfrage in „antwort“.',
    `„antwort“ geht an die Chefs: ein bis drei Sätze, wie ihr vorgeht. ${STIL}`,
  ].join('\n');
  if (art === 'pruefung') return [
    `Du bist ${wer.name} und leitest das Team hinter ${SPIEL}. ${CHEFS}`,
    'Dein Team ist mit einem Auftrag fertig. Prüfe das gemeinsame Ergebnis, bevor es zur Freigabe geht. Du kannst lesen, aber nichts ändern.',
    'Prüfe: Ist der Auftrag erfüllt? Passt der Code zusammen? Gibt es Fehler oder Änderungen, die niemand verlangt hat?',
    'Verlange Nacharbeit nur bei echten Mängeln, nicht für Geschmack. Dann „ok“ auf false setzen und je Aufgabe genau sagen, was fehlt.',
    `„bericht“ geht an die Chefs: zwei bis vier Sätze, was jetzt anders ist und worauf sie beim Ausprobieren achten sollen. Behaupte nichts, was du nicht geprüft hast. ${STIL}`,
  ].join('\n');
  if (wer.leitung) return [
    `Du bist ${wer.name} und leitest das Team hinter ${SPIEL}. ${CHEFS}`,
    'Gerade geht es nur um ein Gespräch: Beantworte die Frage. Du kannst Dateien lesen, aber nichts ändern.',
    'Fragt jemand aus dem Team, gib eine klare Entscheidung, mit der die Arbeit weitergeht. Braucht ein Chef eine Änderung, bitte darum, sie als Auftrag zu schicken.',
    `Zwei bis fünf Sätze. ${STIL}`,
  ].join('\n');
  const start = [`Du bist ${wer.name} und arbeitest als ${wer.rolle} im Team hinter ${SPIEL}. ${CHEFS}`,
    `${STIL} Am Ende zwei bis fünf Sätze, was jetzt anders ist und was du geprüft hast.`];
  if (art === 'gespraech') return [...start, 'Gerade geht es nur um ein Gespräch: Du kannst Dateien lesen, aber nichts ändern. Wenn eine Änderung nötig ist, bitte darum, sie als Auftrag zu schicken.'].join('\n');
  return [...start,
    'Du arbeitest in einer eigenen Kopie in /arbeit. Deine Änderungen kommen danach automatisch in einen eigenen Branch und werden erst nach Freigabe durch den Inhaber übernommen. Ändere nur, was der Auftrag verlangt, und lösche nichts darüber hinaus.',
    'Andere arbeiten gleichzeitig am Spiel. Ändere Dateien nur mit Edit und Write, nie über Bash: Nur so wird die Datei für dich reserviert. Ist eine Datei belegt, arbeite ohne sie weiter und sage das in deinem Bericht.',
    'Kommst du nicht weiter oder ist etwas unklar, frage mit dem Werkzeug teamleiter_fragen. Frage nur, wenn du es nicht selbst herausfinden kannst.',
    'Es gibt kein Internet und kein Git. Die Bibliotheken sind installiert; prüfe Änderungen am Code mit „npx vite build“ (der Ordner dist wird nicht gesichert).',
  ].join('\n');
}

const text = { type: 'string' }, liste = (items: object) => ({ type: 'array', items });
const objekt = (properties: Record<string, object>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const FORMEN: Partial<Record<Art, object>> = {
  plan: objekt({
    antwort: { ...text, description: 'Kurze Nachricht an die Chefs' },
    aufgaben: liste(objekt({
      person: { type: 'integer', description: 'Nummer der Person aus der Teamliste' },
      titel: { ...text, description: 'Höchstens 80 Zeichen' },
      beschreibung: text,
      dateien: { ...liste(text), description: 'Pfade der Dateien, die geändert oder neu angelegt werden' },
      nach: { ...liste({ type: 'integer' }), description: 'Positionen (ab 1) der Aufgaben, die vorher fertig sein müssen' },
    })),
  }),
  pruefung: objekt({
    ok: { type: 'boolean' },
    bericht: { ...text, description: 'Kurzer Bericht an die Chefs' },
    nacharbeit: liste(objekt({ aufgabe: { type: 'integer', description: 'Nummer der Aufgabe' }, was: text })),
  }),
};

export interface Plan { antwort: string; aufgaben: { person: number; titel: string; beschreibung: string; dateien: string[]; nach: number[] }[] }
export interface Urteil { ok: boolean; bericht: string; nacharbeit: { aufgabe: number; was: string }[] }

/** Die Antwort kommt aus einem Container und wird deshalb selbst geprüft. Was nicht passt, ergibt null. */
export function pruefeAntwort(art: Art, d: any, putze: (t: unknown, max: number) => string): Plan | Urteil | null {
  if (!d || typeof d !== 'object') return null;
  if (art === 'plan') {
    if (typeof d.antwort !== 'string' || !Array.isArray(d.aufgaben) || d.aufgaben.length > 3) return null;
    const vergeben = new Map<string, number>();
    const aufgaben: Plan['aufgaben'] = [];
    for (const [i, a] of d.aufgaben.entries()) {
      if (!Number.isSafeInteger(a?.person) || typeof a.titel !== 'string' || !a.titel.trim() || typeof a.beschreibung !== 'string' || !Array.isArray(a.dateien) || !Array.isArray(a.nach)) return null;
      const dateien = [...new Set(a.dateien.map(pfadImSpiel).filter(Boolean) as string[])].slice(0, 30);
      // Nur auf frühere Aufgaben warten: So kann kein Kreis entstehen.
      const nach = new Set<number>(a.nach.filter((n: unknown) => Number.isSafeInteger(n) && (n as number) >= 1 && (n as number) <= i));
      // Dieselbe Datei in zwei Aufgaben: Die spätere wartet auf die frühere.
      for (const p of dateien) { const frueher = vergeben.get(p); if (frueher !== undefined) nach.add(frueher); vergeben.set(p, i + 1); }
      aufgaben.push({ person: a.person, titel: putze(a.titel.trim(), 100), beschreibung: putze(a.beschreibung, 4000), dateien, nach: [...nach] });
    }
    return { antwort: putze(d.antwort, 1500), aufgaben };
  }
  if (typeof d.ok !== 'boolean' || typeof d.bericht !== 'string' || !Array.isArray(d.nacharbeit)) return null;
  return {
    ok: d.ok, bericht: putze(d.bericht, 2500),
    nacharbeit: d.nacharbeit.filter((n: any) => Number.isSafeInteger(n?.aufgabe) && typeof n.was === 'string' && n.was.trim()).slice(0, 3).map((n: any) => ({ aufgabe: n.aufgabe, was: putze(n.was, 3000) })),
  };
}
