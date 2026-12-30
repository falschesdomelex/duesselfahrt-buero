// Verbindet diesen PC mit dem Büro: legt einen eigenen Schlüssel an und trägt die Hooks in Claude Code ein.
//   node pc/einrichten.mjs "Düsselfahrt=C:\Pfad\zum\Spiel" ["Name=Pfad" ...]
//   node pc/einrichten.mjs entfernen
// Nur von diesen Ordnern erscheinen Name und Dateien im Büro, alles andere heißt dort „Anderes Projekt“.
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sende } from './melden.mjs';
import { entferneTeam, gleicheAb } from './team.mjs';

const heim = process.env.BUERO_HEIM ?? os.homedir();
const ziel = path.join(heim, '.duesselfahrt-buero'), claude = path.join(heim, '.claude', 'settings.json');
const hat = fs.existsSync(claude), e = hat ? JSON.parse(fs.readFileSync(claude, 'utf8').replace(/^\uFEFF/, '')) : {};
const unser = h => JSON.stringify(h).includes('.duesselfahrt-buero');
// Eigene Einträge herausnehmen, alles andere bleibt genau so stehen.
for (const [name, liste] of Object.entries(e.hooks ?? {})) {
  if (!liste.some(g => (g.hooks ?? []).some(unser))) continue;
  e.hooks[name] = liste.map(g => ({ ...g, hooks: (g.hooks ?? []).filter(h => !unser(h)) })).filter(g => g.hooks.length);
  if (!e.hooks[name].length) delete e.hooks[name];
}
const schreibe = () => {
  if (e.hooks && !Object.keys(e.hooks).length) delete e.hooks;
  fs.mkdirSync(path.dirname(claude), { recursive: true });
  if (hat) fs.copyFileSync(claude, `${claude}.vor-buero`);
  fs.writeFileSync(`${claude}.neu`, `${JSON.stringify(e, null, 2)}\n`);
  fs.renameSync(`${claude}.neu`, claude);
};

if (process.argv[2] === 'entfernen') {
  schreibe();
  entferneTeam(heim);
  for (const d of ['pc.json', 'melden.mjs', 'auftrag.mjs', 'team.mjs']) fs.rmSync(path.join(ziel, d), { force: true });
  console.log('Die Hooks sind entfernt, dieser PC meldet nichts mehr.');
} else {
  const konfig = path.join(ziel, 'pc.json'), alt = fs.existsSync(konfig) ? JSON.parse(fs.readFileSync(konfig, 'utf8')) : {};
  const ordner = process.argv.slice(2).map(x => { const i = x.indexOf('='); return { name: x.slice(0, i).trim(), pfad: path.resolve(x.slice(i + 1)) }; }).filter(o => o.name && fs.existsSync(o.pfad));
  const k = { adresse: process.env.BUERO_ADRESSE ?? alt.adresse ?? 'http://localhost:5410', token: alt.token ?? randomBytes(32).toString('base64url'), ordner: ordner.length ? ordner : alt.ordner ?? [] };
  fs.mkdirSync(ziel, { recursive: true });
  fs.writeFileSync(konfig, JSON.stringify(k, null, 2), { mode: 0o600 });
  for (const d of ['team.mjs', 'melden.mjs', 'auftrag.mjs']) fs.copyFileSync(path.join(import.meta.dirname, d), path.join(ziel, d));
  const h = mehr => ({ hooks: [{ type: 'command', command: process.execPath, args: [path.join(ziel, 'melden.mjs')], timeout: 5, ...mehr }] });
  const neu = { UserPromptSubmit: h(), PreToolUse: { matcher: 'Read|Edit|Write|NotebookEdit|Bash|PowerShell|Agent', ...h({ async: true }) }, Stop: h({ async: true }), SubagentStart: { matcher: '^buero-', ...h({ async: true }) }, SubagentStop: { matcher: '^buero-', ...h({ async: true }) }, Notification: h({ async: true }), SessionEnd: h() };
  e.hooks ??= {};
  for (const [name, g] of Object.entries(neu)) (e.hooks[name] ??= []).push(g);
  schreibe();
  // Ist das Büro gerade offen, stehen die Agents gleich in Claude bereit. Sonst beim nächsten Mal.
  const { d } = await sende(k, { team: true }, 3000);
  if (d.team) gleicheAb(d.team, heim);
  // Nur dieser Prüfwert kommt auf den Server, der Schlüssel selbst bleibt hier.
  console.log(createHash('sha256').update(k.token).digest('hex'));
}
