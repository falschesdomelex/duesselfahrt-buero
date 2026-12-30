// Sorgt dafür, dass nie zwei Agents gleichzeitig dieselbe Datei ändern.
import path from 'node:path';

export type Antwort = { ok: true } | { ok: false; grund: 'belegt'; von: number } | { ok: false; grund: 'veraltet' } | { ok: false; grund: 'ungueltig' };

/** Pfad innerhalb des Spiels, einheitlich geschrieben. Alles außerhalb ist null. */
export function pfadImSpiel(p: unknown): string | null {
  if (typeof p !== 'string' || !p || p.length > 300 || p.includes('\0')) return null;
  const n = path.posix.normalize(p.replace(/^\/arbeit\//, '').replace(/^\.\//, ''));
  return n === '.' || n.startsWith('/') || n === '..' || n.startsWith('../') ? null : n.replace(/\/$/, '');
}

export class Sperren {
  private halter = new Map<string, number>();
  private beginn = new Map<number, number>();
  private geaendert = new Map<string, number>();
  private uhr = 0;

  /** Alle vorgesehenen Dateien auf einmal oder gar keine, damit sich niemand gegenseitig blockiert. */
  beginne(id: number, dateien: string[]): { datei: string; von: number } | null {
    for (const d of dateien) {
      const von = this.halter.get(d);
      if (von !== undefined && von !== id) return { datei: d, von };
    }
    this.beginn.set(id, ++this.uhr);
    for (const d of dateien) this.halter.set(d, id);
    return null;
  }

  /** Wird vor jeder Änderung gefragt. */
  nimm(id: number, datei: unknown): Antwort {
    const d = pfadImSpiel(datei), start = this.beginn.get(id);
    if (!d || start === undefined) return { ok: false, grund: 'ungueltig' };
    const von = this.halter.get(d);
    if (von !== undefined && von !== id) return { ok: false, grund: 'belegt', von };
    // Jemand hat die Datei geändert, während dieser Agent schon mit seiner Kopie arbeitete.
    if ((this.geaendert.get(d) ?? 0) > start) return { ok: false, grund: 'veraltet' };
    this.halter.set(d, id);
    return { ok: true };
  }

  ende(id: number, geaendert: string[] = []) {
    const jetzt = ++this.uhr;
    for (const d of geaendert) this.geaendert.set(d, jetzt);
    for (const [d, von] of this.halter) if (von === id) this.halter.delete(d);
    this.beginn.delete(id);
    if (!this.beginn.size) this.geaendert.clear();
  }
  haelt(id: number) { return [...this.halter].filter(([, von]) => von === id).map(([d]) => d); }
}
