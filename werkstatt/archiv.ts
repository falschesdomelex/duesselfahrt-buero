// Git-Archiv des Spiels. Agents haben keinen Zugriff darauf: Sie bekommen nur eine Kopie der Dateien,
// die Werkstatt übernimmt danach die Änderungen in einen eigenen Branch.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export type Zeile = [' ' | '+' | '-' | '@', string];
export interface Ergebnis { zweig: string; dateien: { art: string; pfad: string }[]; diff: Zeile[]; gekuerzt: boolean }

const MAX_ZEILEN = 600;

export class Archiv {
  private archiv: string; private arbeit: string;
  constructor(archiv: string, arbeit: string) { 
    this.archiv = archiv; this.arbeit = arbeit;
    fs.mkdirSync(arbeit, { recursive: true, mode: 0o711 });
    // Lässt sich neu erzeugen und gehört nicht ins Archiv.
    fs.writeFileSync(`${archiv}.ausnahmen`, 'node_modules/\ndist/\n.vite/\n*.log\n.env\n.env.*\n*.pem\n*.key\n.claude/\n');
  }

  private git(args: string[], env: Record<string, string> = {}): Promise<{ code: number; aus: string }> {
    return new Promise((ok, nein) => execFile('git', args, {
      maxBuffer: 256e6, encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: '/nonexistent', LANG: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1', GIT_DIR: this.archiv, GIT_TERMINAL_PROMPT: '0', ...env },
    }, (e: any, aus, err) => {
      if (e && typeof e.code !== 'number') return nein(e);
      if (e && e.code > 1) return nein(new Error(`git ${args[0]}: ${err.slice(0, 300)}`));
      ok({ code: e?.code ?? 0, aus });
    }));
  }
  private async muss(args: string[], env?: Record<string, string>) {
    const r = await this.git(args, env);
    if (r.code) throw new Error(`git ${args[0]} ist fehlgeschlagen`);
    return r.aus.trim();
  }
  private wer(name: string) {
    const n = name.replace(/[<>\n\r]/g, '').slice(0, 60) || 'Büro';
    return { GIT_AUTHOR_NAME: n, GIT_AUTHOR_EMAIL: 'agent@buero.invalid', GIT_COMMITTER_NAME: 'Büro', GIT_COMMITTER_EMAIL: 'werkstatt@buero.invalid' };
  }
  ordner(id: number) { return path.join(this.arbeit, String(id)); }
  private umgebung(id: number) { return { GIT_WORK_TREE: this.ordner(id), GIT_INDEX_FILE: path.join(this.arbeit, `${id}.index`) }; }

  private async ref(name: string): Promise<string | null> {
    const r = await this.git(['rev-parse', '-q', '--verify', `refs/heads/${name}`]);
    return r.code ? null : r.aus.trim();
  }
  /** Alle Aufgaben eines Auftrags sammeln sich in einem gemeinsamen Branch. */
  private sammel(gruppe: number) { return `gruppe/auftrag-${gruppe}`; }

  /** Frische Kopie: der gemeinsame Stand des Auftrags, sonst der freigegebene. Gibt den Ausgangspunkt zurück. */
  async auschecken(id: number, gruppe: number): Promise<string> {
    this.aufraeumen(id);
    fs.mkdirSync(this.ordner(id));
    const stand = await this.ref(this.sammel(gruppe)) ?? await this.muss(['rev-parse', 'refs/heads/main']);
    const u = this.umgebung(id);
    await this.muss(['read-tree', stand], u);
    await this.muss(['checkout-index', '-a', `--prefix=${this.ordner(id)}/`], u);
    return stand;
  }
  aufraeumen(id: number) {
    fs.rmSync(this.ordner(id), { recursive: true, force: true });
    fs.rmSync(path.join(this.arbeit, `${id}.index`), { force: true });
  }

  /** Ein untergeschobenes .git könnte Git-Befehle auf dem Server beeinflussen. */
  private ohneGit(ordner: string) {
    const suche = [ordner];
    while (suche.length) {
      for (const e of fs.readdirSync(suche[0], { withFileTypes: true })) {
        if (e.name.toLowerCase() === '.git') throw new Error('Unerlaubter Ordner .git in den Änderungen');
        if (e.isDirectory()) suche.push(path.join(suche[0], e.name));
      }
      suche.shift();
    }
  }
  private async unterschied(was: string[], zweig: string, u?: Record<string, string>): Promise<Ergebnis | null> {
    const namen = (await this.muss(['diff', '--no-renames', '--name-status', '-z', ...was], u)).split('\0').filter(Boolean);
    if (!namen.length) return null;
    const dateien = [];
    for (let i = 0; i + 1 < namen.length; i += 2) dateien.push({ art: ({ A: 'neu', M: 'geändert', D: 'gelöscht' } as any)[namen[i]] ?? namen[i], pfad: namen[i + 1] });
    const roh = await this.muss(['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--no-renames', ...was], u);
    return { zweig, dateien, ...zerlege(roh) };
  }

  /**
   * Erst nach dem Ende des Containers aufrufen. Ohne Änderungen: null.
   * „darf“ bekommt alle geänderten Dateien und nennt einen Grund, wenn sie nicht gesichert werden dürfen.
   */
  async sichern(id: number, gruppe: number, stand: string, agent: string, titel: string, darf: (pfade: string[]) => string | null = () => null): Promise<Ergebnis | null> {
    this.ohneGit(this.ordner(id));
    const u = this.umgebung(id);
    await this.muss(['-c', `core.excludesFile=${this.archiv}.ausnahmen`, 'add', '-A', '.'], u);
    const ergebnis = await this.unterschied(['--cached', stand], `agent/auftrag-${id}`, u);
    if (!ergebnis) return null;
    const nein = darf(ergebnis.dateien.map(d => d.pfad));
    if (nein) throw new Error(nein);
    const baum = await this.muss(['write-tree'], u);
    const zweig = `agent/auftrag-${id}`;
    const text = `${titel.replace(/\s+/g, ' ').slice(0, 100)}\n\nAuftrag #${id}`;
    const neu = await this.muss(['commit-tree', baum, '-p', stand, '-m', text], this.wer(agent));
    // Ein gleichnamiger Branch aus früherer Zeit wird umbenannt, nie überschrieben.
    const frueher = await this.git(['rev-parse', '-q', '--verify', `refs/heads/${zweig}`]);
    if (!frueher.code) await this.muss(['update-ref', `refs/heads/alt/auftrag-${id}-${Date.now()}`, frueher.aus.trim()]);
    await this.muss(['update-ref', `refs/heads/${zweig}`, neu]);
    // In den gemeinsamen Branch des Auftrags übernehmen.
    const sammel = this.sammel(gruppe), bisher = await this.ref(sammel);
    if (!bisher || bisher === stand) await this.muss(['update-ref', `refs/heads/${sammel}`, neu]);
    else {
      const r = await this.vereine(bisher, neu, `Aufgabe #${id} dazu`, agent);
      if (typeof r !== 'string') throw new Error(`Die Änderungen passen nicht zusammen: ${r.konflikt.join(', ')}`);
      await this.muss(['update-ref', `refs/heads/${sammel}`, r, bisher]);
    }
    return ergebnis;
  }
  private async vereine(alt: string, dazu: string, text: string, wer: string): Promise<string | { konflikt: string[] }> {
    const r = await this.git(['merge-tree', '--write-tree', '--name-only', alt, dazu]);
    if (r.code) return { konflikt: r.aus.split('\n\n')[0].split('\n').slice(1).filter(Boolean).slice(0, 5) };
    return this.muss(['commit-tree', r.aus.split('\n')[0].trim(), '-p', alt, '-p', dazu, '-m', text], this.wer(wer));
  }

  /** Alles, was ein Auftrag bisher geändert hat. */
  async gesamt(gruppe: number): Promise<Ergebnis | null> {
    const kopf = await this.ref(this.sammel(gruppe));
    if (!kopf) return null;
    return this.unterschied([await this.muss(['merge-base', 'refs/heads/main', kopf]), kopf], this.sammel(gruppe));
  }

  /** Übernimmt einen Auftrag in den freigegebenen Stand. Bei widersprüchlichen Änderungen passiert nichts. */
  async uebernehmen(gruppe: number, wer: string): Promise<{ ok: boolean; grund?: string }> {
    const zweig = await this.ref(this.sammel(gruppe));
    if (!zweig) return { ok: false, grund: 'Dazu gibt es keine Änderungen.' };
    const alt = await this.muss(['rev-parse', 'refs/heads/main']);
    const r = await this.vereine(alt, zweig, `Auftrag #${gruppe} übernommen\n\nFreigegeben von ${wer}`, wer);
    if (typeof r !== 'string') return { ok: false, grund: `Passt nicht mehr zum aktuellen Stand: ${r.konflikt.join(', ')}` };
    await this.muss(['update-ref', 'refs/heads/main', r, alt]);
    return { ok: true };
  }

  /**
   * Neuer Spielstand vom PC: kommt auf den Branch „spiel“ und wird mit dem vereint, was hier schon freigegeben ist.
   * Erst wenn „probe“ den vereinten Stand gebaut hat, gilt er. Sonst bleibt alles, wie es war.
   */
  async einspielen(ordner: string, probe: (ordner: string) => Promise<string | null>): Promise<{ ok: boolean; text: string }> {
    this.ohneGit(ordner);
    const main = await this.muss(['rev-parse', 'refs/heads/main']);
    const spiel = await this.ref('spiel') ?? (await this.muss(['rev-list', '--max-parents=0', main])).split('\n')[0];
    const index = path.join(this.arbeit, 'einspielen.index'), u = { GIT_WORK_TREE: ordner, GIT_INDEX_FILE: index };
    const pruef = path.join(this.arbeit, 'einspielen');
    const weg = () => { fs.rmSync(index, { force: true }); fs.rmSync(pruef, { recursive: true, force: true }); };
    weg();
    try {
      await this.muss(['-c', `core.excludesFile=${this.archiv}.ausnahmen`, 'add', '-A', '.'], u);
      const neues = await this.unterschied(['--cached', spiel], 'spiel', u);
      if (!neues) return { ok: true, text: 'Der Server hat schon den neuesten Stand.' };
      const wann = new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' });
      const stand = await this.muss(['commit-tree', await this.muss(['write-tree'], u), '-p', spiel, '-m', `Spielstand vom ${wann}`], this.wer('Spielstand'));
      const r = spiel === main ? stand : await this.vereine(main, stand, `Spielstand vom ${wann} eingespielt`, 'Büro');
      if (typeof r !== 'string') return { ok: false, text: `Nicht eingespielt: In diesen Dateien widersprechen sich PC und freigegebene Änderungen: ${r.konflikt.join(', ')}` };
      fs.rmSync(index, { force: true }); fs.mkdirSync(pruef);
      await this.muss(['read-tree', r], u);
      await this.muss(['checkout-index', '-a', `--prefix=${pruef}/`], u);
      const nein = await probe(pruef);
      if (nein) return { ok: false, text: `Nicht eingespielt: Dieser Stand lässt sich nicht bauen.\n${nein}` };
      await this.muss(['update-ref', 'refs/heads/main', r, main]);
      await this.muss(['update-ref', 'refs/heads/spiel', stand]);
      return { ok: true, text: `Eingespielt: ${neues.dateien.length === 1 ? 'eine Datei' : `${neues.dateien.length} Dateien`} neu, geändert oder gelöscht.` };
    } finally { weg(); }
  }
}

export function zerlege(roh: string): { diff: Zeile[]; gekuerzt: boolean } {
  const diff: Zeile[] = [];
  let imText = false;
  for (const z of roh.split('\n')) {
    if (z.startsWith('diff --git ')) { imText = false; diff.push(['@', z.replace(/^diff --git .* b\//, '')]); continue; }
    if (z.startsWith('Binary files')) { diff.push([' ', '(Bild oder andere Binärdatei)']); continue; }
    if (z.startsWith('@@')) { if (imText) diff.push([' ', '…']); imText = true; continue; }
    if (imText && /^[ +-]/.test(z)) diff.push([z[0] as ' ', z.slice(1, 400)]);
    if (diff.length >= MAX_ZEILEN) return { diff, gekuerzt: true };
  }
  return { diff, gekuerzt: false };
}
