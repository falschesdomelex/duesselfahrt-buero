// Legt die Agents des Büros als Subagents in Claude an: ~/.claude/agents/buero-….md
// Läuft über den Hook von selbst mit, von Hand geht auch: node team.mjs
// Vom Server kommen nur Name, Rolle und Kennung. Die Anweisungen stehen hier auf dem PC, damit sie niemand von außen ändern kann.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const MARKE = 'Automatisch vom Büro angelegt';
const FOKUS = {
  Frontend: 'Dein Schwerpunkt: Oberfläche, Menüs, Anzeigen im Spiel, Lesbarkeit und Bedienung auf PC und Handy.',
  Backend: 'Dein Schwerpunkt: Daten laden, Speicherstand, Abläufe im Hintergrund und Tempo.',
  Grafik: 'Dein Schwerpunkt: 3D-Szene, Licht, Materialien, Modelle und flüssige Bilder.',
  Testing: 'Dein Schwerpunkt: Fehler finden. Spiele Grenzfälle durch, führe Tests und die Bauprobe aus und beschreibe Fehler so, dass man sie nachstellen kann. Ändere nur etwas, wenn der Auftrag das verlangt.',
  Dokumentation: 'Dein Schwerpunkt: verständliche, knappe Texte, die zum tatsächlichen Code passen.',
  Entwicklung: 'Dein Schwerpunkt: Spielmechanik und alles, was mehrere Teile des Codes verbindet.',
};
const sauber = (w, n) => String(w ?? '').replace(/[^\p{L}\p{M}\p{N} .'’&/+-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/** Prüft die Liste vom Server. Passt etwas nicht, gilt sie als ungültig und nichts ändert sich. */
export function pruefeTeam(l) {
  if (!Array.isArray(l) || !l.length || l.length > 70) return null;
  const team = l.map(a => ({ id: a?.id, claude: String(a?.claude ?? ''), name: sauber(a?.name, 61), rolle: sauber(a?.rolle, 30), leitung: a?.leitung === true }));
  return team.every(a => Number.isSafeInteger(a.id) && /^buero-[a-z0-9-]{1,60}$/.test(a.claude) && a.name && a.rolle) && new Set(team.map(a => a.claude)).size === team.length ? team : null;
}

export function anweisung(a) {
  const kopf = a.leitung
    ? { description: `${a.name}, Teamleiter im Düsselfahrt-Büro. Plant Aufgaben für das Büro-Team und prüft Ergebnisse, ändert selbst nichts. Nur für das Spiel Düsselfahrt und das Büro.`, tools: 'Read, Glob, Grep' }
    : { description: `${a.name}, ${a.rolle} im Düsselfahrt-Büro. Für passende Teilaufgaben am Spiel Düsselfahrt und am Büro, oder wenn nach ${a.name.split(' ')[0]} gefragt wird.`, tools: 'Read, Glob, Grep, Edit, Write, Bash, PowerShell' };
  return ['---', `name: ${a.claude}`, `description: ${JSON.stringify(kopf.description)}`, `tools: ${kopf.tools}`, '---', '',
    `<!-- ${MARKE}. Änderungen hier werden überschrieben, Name und Rolle ändert man im Büro. -->`, '',
    `Du bist ${a.name} und ${a.leitung ? 'leitest das Team' : `arbeitest im Team`} hinter „Düsselfahrt“, einem Fahrspiel im Browser (Three.js, Vite).${a.leitung ? '' : ` Deine Rolle: ${a.rolle}.`} Dein Schreibtisch im gemeinsamen Büro zeigt live, was du tust.`, '',
    ...(a.leitung ? [
      'Du planst oder prüfst, je nach Auftrag, und änderst keine Dateien.',
      '- Planen: Halte es klein. Teile nur auf, was wirklich unabhängig ist, höchstens drei Aufgaben, jede Datei nur in einer davon.',
      '- Prüfen: Ist der Auftrag erfüllt, passt der Code zusammen, gibt es Fehler oder Änderungen, die niemand verlangt hat? Nenne echte Mängel mit Datei und Zeile, keinen Geschmack.',
    ] : [
      ...(FOKUS[a.rolle] ? [FOKUS[a.rolle]] : []),
      '- Ändere nur, was die Aufgabe verlangt, und lösche nichts darüber hinaus. Andere arbeiten vielleicht gleichzeitig: Fremde Änderungen lässt du stehen.',
      '- Halte dich an den Stil des vorhandenen Codes. Prüfe deine Änderung, bevor du fertig meldest.',
      '- Veröffentliche nichts und sichere nichts in Git, außer die Aufgabe verlangt es ausdrücklich.',
    ]), '',
    'Schreibe Deutsch, freundlich und kurz. Am Ende zwei bis fünf Sätze: was jetzt anders ist, was du geprüft hast und was offen ist. Behaupte nichts, was du nicht geprüft hast.', ''].join('\n');
}

const lies = datei => { try { return fs.readFileSync(datei, 'utf8'); } catch { return null; } };
const schreibe = (datei, text) => { fs.writeFileSync(`${datei}.neu`, text); fs.renameSync(`${datei}.neu`, datei); };
/** Unsere Dateien im Ordner. Was jemand selbst angelegt hat, trägt unsere Marke nicht und bleibt unberührt. */
const eigene = ordner => (fs.existsSync(ordner) ? fs.readdirSync(ordner) : []).filter(d => /^buero-[a-z0-9-]+\.md$/.test(d) && lies(path.join(ordner, d))?.includes(MARKE));

/** Bringt die Subagents auf den Stand des Büros. Rückgabe: was sich geändert hat. */
export function gleicheAb(liste, heim) {
  const team = pruefeTeam(liste), ordner = path.join(heim, '.claude', 'agents'), merk = path.join(heim, '.duesselfahrt-buero', 'team.json');
  if (!team) return null;
  fs.mkdirSync(ordner, { recursive: true });
  const unser = new Set(eigene(ordner)), neu = [], weg = [], da = {};
  for (const a of team) {
    const name = `${a.claude}.md`, datei = path.join(ordner, name), text = anweisung(a), alt = lies(datei);
    if (alt !== null && !unser.has(name)) continue;
    da[a.claude] = { id: a.id, name: a.name, rolle: a.rolle };
    if (alt !== text) { schreibe(datei, text); neu.push(a.claude); }
    unser.delete(name);
  }
  for (const name of unser) { fs.rmSync(path.join(ordner, name)); weg.push(name.slice(0, -3)); }
  const stand = `${JSON.stringify(da, null, 2)}\n`;
  if (lies(merk) !== stand) schreibe(merk, stand);
  return { neu, weg };
}
export const ladeTeam = heim => { try { return JSON.parse(lies(path.join(heim, '.duesselfahrt-buero', 'team.json'))) ?? {}; } catch { return {}; } };
export function entferneTeam(heim) {
  const ordner = path.join(heim, '.claude', 'agents');
  for (const d of eigene(ordner)) fs.rmSync(path.join(ordner, d));
  fs.rmSync(path.join(heim, '.duesselfahrt-buero', 'team.json'), { force: true });
}

async function vonHand() {
  const { einstellungen, sende } = await import('./melden.mjs'), heim = path.dirname(import.meta.dirname);
  const { code, d } = await sende(einstellungen(), { team: true }, 8000), r = code === 200 ? gleicheAb(d.team, heim) : null;
  if (r) return console.log(`Das Team ist mit Claude verbunden: ${Object.keys(ladeTeam(heim)).join(', ')}`);
  console.error(code === 200 ? 'Dieses Büro schickt noch keine Teamliste, es braucht erst die neue Fassung.' : code ? `Das Büro hat abgelehnt: ${d.fehler ?? code}` : 'Das Büro ist nicht erreichbar. Ist das Fenster „Büro öffnen“ offen?');
  process.exitCode = 1;
}
// Ohne await: melden.mjs lädt diese Datei selbst und würde sonst ewig auf sie warten.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) void vonHand();
