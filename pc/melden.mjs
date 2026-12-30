// Claude-Code-Hook: sagt dem Büro, woran diese Sitzung gerade arbeitet.
// Es gehen nur Projektname, Tätigkeit, Dateiname und bei Subagents aus dem Büro deren Nummer hinaus. Eingaben, Befehle, Inhalte und Ausgaben bleiben auf dem PC.
// Der Hook hält Claude nie auf: kurze Wartezeit, keine Fehlermeldungen, immer Ergebnis 0.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gleicheAb, ladeTeam } from './team.mjs';

const TUT = { Read: 'liest', Edit: 'aendert', Write: 'aendert', NotebookEdit: 'aendert', Bash: 'befehl', PowerShell: 'befehl', Agent: 'helfer', Task: 'helfer' };
export const GEHEIM = /(^|[/\\._-])(env|secrets?|geheim\w*|passw\w*|token|credentials?|keys?|id_(rsa|ed25519)|testzugang)([/\\._-]|$)|\.(pem|key|p12|pfx|sqlite\S*)$/i;
const innen = (ordner, p) => { const r = path.relative(ordner, p); return p && !r.startsWith('..') && !path.isAbsolute(r) ? r : null; };

/** Die Nummern aller Büro-Aufträge in einer Eingabe. */
export const nummern = t => [...new Set([...String(t ?? '').matchAll(/Büro-Auftrag #(\d{1,6})\b/g)].map(x => Number(x[1])))].slice(0, 30);

/** Macht aus der Hook-Meldung das Wenige, was das Büro wissen darf. */
export function uebersetze(e, ordner, team = {}) {
  const ereignis = e.hook_event_name, eingabe = e.tool_input ?? {}, pfad = String(eingabe.file_path ?? eingabe.notebook_path ?? '');
  // Arbeitet hier jemand aus dem Büro als Subagent? Andere Subagents zählen nur zur Sitzung.
  const wer = e.agent_id && Object.hasOwn(team, e.agent_type ?? '') ? team[e.agent_type].id : null, phase = { SubagentStart: 'beginn', SubagentStop: 'ende' }[ereignis];
  if (phase && wer == null) return null;
  const tut = phase ? 'helfer' : { UserPromptSubmit: 'denkt', Stop: 'fertig', Notification: 'wartet', SessionEnd: 'ende', PreToolUse: TUT[e.tool_name] ?? 'arbeitet' }[ereignis];
  if (!tut || !e.session_id) return null;
  const passt = p => ordner.filter(o => p && innen(o.pfad, p) !== null).sort((a, b) => b.pfad.length - a.pfad.length)[0];
  const o = passt(String(e.cwd ?? '')) ?? passt(pfad), rel = o && pfad ? innen(o.pfad, pfad) : null;
  const nr = ereignis === 'UserPromptSubmit' ? nummern(e.prompt)[0] : null;
  const kurz = t => createHash('sha256').update(`buero:${t}`).digest('hex').slice(0, 16);
  return {
    sitzung: kurz(e.session_id), tut, projekt: o?.name ?? 'Anderes Projekt',
    datei: !rel ? '' : GEHEIM.test(rel) ? 'geschützte Datei' : rel.replaceAll('\\', '/').slice(-120), ...(nr && o && { auftrag: Number(nr) }),
    ...(wer != null && { agent: wer, helfer: kurz(`${e.session_id}:${e.agent_id}`), ...(phase && { phase }) }),
  };
}

/** Schickt etwas an das Büro. Klappt nur, solange die Verbindung („Büro öffnen“) steht. */
export const sende = (k, daten, warte = 900) => new Promise(ok => {
  const text = JSON.stringify(daten), u = new URL(k.adresse);
  const r = http.request({ host: '127.0.0.1', port: u.port, path: '/api/pc', method: 'POST', headers: { host: u.host, 'content-type': 'application/json', 'content-length': Buffer.byteLength(text), authorization: `Bearer ${k.token}` } }, a => {
    let t = '';
    a.setEncoding('utf8').on('data', x => { t += x; }).on('end', () => { let d = {}; try { d = JSON.parse(t); } catch { /* egal */ } clearTimeout(uhr); ok({ code: a.statusCode, d }); });
  });
  const uhr = setTimeout(() => r.destroy(), warte);
  r.on('error', () => { clearTimeout(uhr); ok({ code: 0, d: {} }); });
  r.end(text);
});
export const einstellungen = () => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'pc.json'), 'utf8'));

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const teile = [];
    for await (const x of process.stdin) teile.push(x);
    const heim = path.dirname(import.meta.dirname), team = ladeTeam(heim);
    const k = einstellungen(), e = JSON.parse(Buffer.concat(teile).toString('utf8')), m = uebersetze(e, k.ordner, team);
    if (m?.auftrag) {
      const alle = nummern(e.prompt), l = Object.entries(team).map(([claude, a]) => `${claude} (${a.rolle})`);
      const kollegen = l.length ? ` Das Team aus dem Büro steht als Subagents bereit: ${l.join(', ')}. Gib ihnen Teilaufgaben, wenn das der Aufgabe hilft; das Büro zeigt dann an ihrem Schreibtisch, was sie tun.` : '';
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext:
        `${alle.length > 1 ? `Hier sind mehrere Aufträge aus dem gemeinsamen Büro: ${alle.map(n => `#${n}`).join(', ')}. Melde jeden einzeln mit seiner Nummer, sobald er fertig ist. Für jeden gilt: ` : `Diese Aufgabe ist Auftrag #${m.auftrag} aus dem gemeinsamen Büro. `}Wenn sie fertig und geprüft ist, melde sie dort mit einem kurzen Bericht in einfachem Deutsch (zwei bis vier Sätze, keine Geheimnisse, keine privaten Pfade): node "${path.join(import.meta.dirname, 'auftrag.mjs')}" fertig ${alle.length > 1 ? 'NUMMER' : m.auftrag} "Bericht". Meldet der Befehl einen Fehler, sag es dem Nutzer; er kann den Auftrag auch im Büro als erledigt melden.${kollegen}` } }));
    }
    if (m) { const { d } = await sende(k, m); if (d.team) gleicheAb(d.team, heim); }
  } catch { /* Das Büro ist nur Zuschauer. */ }
}
