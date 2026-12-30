// Woran der Inhaber in seinen eigenen Claude-Sitzungen gerade arbeitet. Nur im Arbeitsspeicher, nur grobe Angaben:
// Projekt, Tätigkeit und Dateiname. Eingaben, Befehle und Inhalte verlassen den PC nie.
export const TUT: Record<string, string> = {
  denkt: 'Denkt nach', liest: 'Liest', aendert: 'Ändert', befehl: 'Führt einen Befehl aus', helfer: 'Lässt Helfer arbeiten', arbeitet: 'Arbeitet',
  wartet: 'Wartet auf eine Antwort', fertig: 'Bereit',
};
const STILL_MS = 12 * 60_000, WEG_MS = 30 * 60_000;
const GEHEIM = /(^|[/\\._-])(env|secrets?|geheim\w*|passw\w*|passwort|token|credentials?|keys?|id_(rsa|ed25519)|testzugang)([/\\._-]|$)|\.(pem|key|p12|pfx|sqlite\S*)$/i;

const sauber = (w: unknown, n: number) => String(w ?? '').replace(/[\p{C}\\]/gu, '').trim().slice(0, n);
/** Gekürzt, und Dateien mit Geheimnissen verdeckt. */
export const dateiname = (w: unknown) => { const d = sauber(w, 120); return GEHEIM.test(d) ? 'geschützte Datei' : d; };

export interface Sitzung { id: string; projekt: string; tut: string; datei: string; aktiv: boolean; auftrag: number | null; zeit: number }

export class Sitzungen {
  private alle = new Map<string, Sitzung>();
  private uhr: NodeJS.Timeout | null = null; private sende: (l: Sitzung[]) => void;
  constructor(sende: (l: Sitzung[]) => void) { this.sende = sende; }

  /** Nimmt eine Meldung vom PC an. Alles wird hier noch einmal geprüft und gekürzt. */
  melde(d: Record<string, any>): boolean {
    const id = String(d.sitzung ?? ''), tut = String(d.tut ?? '');
    if (!/^[a-f0-9]{16}$/.test(id) || (tut !== 'ende' && !Object.hasOwn(TUT, tut))) return false;
    if (tut === 'ende') { if (this.alle.delete(id)) this.bald(); return true; }
    const vorher = this.alle.get(id);
    this.alle.set(id, {
      id, projekt: sauber(d.projekt, 40) || 'Anderes Projekt', tut: TUT[tut], datei: dateiname(d.datei),
      aktiv: tut !== 'fertig' && tut !== 'wartet', auftrag: Number(d.auftrag) || vorher?.auftrag || null, zeit: Date.now(),
    });
    if (this.alle.size > 30) this.alle.delete([...this.alle.values()].sort((a, b) => a.zeit - b.zeit)[0].id);
    this.bald();
    return true;
  }
  auftrag(id: unknown): number | null { return this.alle.get(String(id))?.auftrag ?? null; }
  /** Lange still heißt: Die Sitzung ruht oder ihr Ende kam nicht an. */
  aufraeumen(jetzt = Date.now()) {
    for (const x of this.alle.values()) {
      if (jetzt - x.zeit > WEG_MS) { this.alle.delete(x.id); this.bald(); }
      else if (x.aktiv && jetzt - x.zeit > STILL_MS) { x.aktiv = false; x.tut = TUT.fertig; x.datei = ''; this.bald(); }
    }
  }
  /** Aktive zuerst, sonst in fester Reihenfolge, damit die Tafeln nicht ständig die Plätze tauschen. */
  liste(): Sitzung[] { return [...this.alle.values()].sort((a, b) => Number(b.aktiv) - Number(a.aktiv)); }
  private bald() {
    if (this.uhr) return;
    this.uhr = setTimeout(() => { this.uhr = null; this.sende(this.liste()); }, 400);
    this.uhr.unref();
  }
}