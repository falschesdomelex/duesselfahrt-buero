// Läuft im Container: führt genau einen Auftrag mit dem Claude Agent SDK aus.
// Eingabe: JSON-Zeilen auf stdin (erst der Auftrag, danach Nachrichten). Ausgabe: JSON-Zeilen auf stdout.
import http from 'node:http';
import readline from 'node:readline';
import { createSdkMcpServer, query, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';

const melde = e => process.stdout.write(JSON.stringify(e) + '\n');

// Einziger Weg nach draußen: der Vermittlungsdienst hinter einem Unix-Socket. Dort liegt der API-Key, hier nicht.
const weiche = http.createServer((an, aus) => {
  const hin = http.request({ socketPath: '/vermittler/api.sock', path: an.url, method: an.method, headers: an.headers }, r => {
    aus.writeHead(r.statusCode, r.headers);
    r.pipe(aus);
  });
  hin.on('error', () => { if (!aus.headersSent) aus.writeHead(502); aus.end(); });
  aus.on('close', () => hin.destroy());
  an.pipe(hin);
});
await new Promise(f => weiche.listen(8080, '127.0.0.1', f));

// ---- Eingabe: Nachrichten der Chefs kommen auch während der Arbeit an.
const wartend = [];
let wecker = null, zu = false;
const wecke = () => { wecker?.(); wecker = null; };
const nachricht = text => ({ type: 'user', message: { role: 'user', content: text }, parent_tool_use_id: null });
async function* eingabe() {
  while (true) {
    while (wartend.length) yield nachricht(wartend.shift());
    if (zu) return;
    await new Promise(f => { wecker = f; });
  }
}

// ---- Rückfragen an die Werkstatt: Ist die Datei frei? Was sagt der Teamleiter?
const offen = new Map();
let frageNr = 0;
const frage = (typ, daten, minuten, sonst) => new Promise(f => {
  const nr = ++frageNr, uhr = setTimeout(() => { offen.delete(nr); f(sonst); }, minuten * 60_000);
  offen.set(nr, d => { clearTimeout(uhr); offen.delete(nr); f(d); });
  melde({ typ, nr, ...daten });
});

let auftrag, schluss;
const bereit = new Promise(f => {
  readline.createInterface({ input: process.stdin }).on('line', zeile => {
    let d; try { d = JSON.parse(zeile); } catch { return; }
    if (!auftrag) { auftrag = d; wartend.push(d.prompt); f(); return; }
    if (d.typ === 'antwort') { offen.get(d.nr)?.(d); return; }
    if (zu) return;
    clearTimeout(schluss);
    wartend.push(d.text);
    melde({ typ: 'angekommen', nr: d.nr });
    wecke();
  });
});
await bereit;

const kurz = p => String(p ?? '').replace(/^\/arbeit\/?/, '') || '.';
const schreibt = !auftrag.nurLesen;
const werkzeuge = schreibt ? ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash'] : ['Read', 'Glob', 'Grep'];
const FRAGEN = 'mcp__buero__teamleiter_fragen';

/** Vor jeder Änderung fragt der Agent, ob die Datei frei ist. Die Werkstatt prüft das Ergebnis am Ende noch einmal selbst. */
async function reserviere(e) {
  const d = await frage('sperre', { datei: String(e.tool_input?.file_path ?? '') }, 1, { ok: false, grund: 'Die Datei konnte gerade nicht reserviert werden.' });
  return d.ok ? {} : { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: String(d.grund) } };
}
let gefragt = 0;
const buero = () => createSdkMcpServer({ name: 'buero', alwaysLoad: true, tools: [
  tool('teamleiter_fragen', 'Stellt dem Teamleiter eine Frage und wartet auf die Antwort. Nur, wenn du ohne sie nicht weiterkommst.', { frage: z.string().min(1).max(1500) }, async ({ frage: text }) => {
    const d = ++gefragt > 2 ? null : await frage('frage', { text }, 10, null);
    return { content: [{ type: 'text', text: d ? String(d.text) : 'Gerade antwortet niemand. Entscheide selbst, wähle den vorsichtigsten Weg und erwähne es in deinem Bericht.' }] };
  }),
] });

const strom = query({
  prompt: eingabe(),
  options: {
    cwd: '/arbeit', model: auftrag.modell, effort: auftrag.gruendlichkeit,
    systemPrompt: { type: 'preset', preset: 'claude_code', append: auftrag.rolle },
    tools: werkzeuge, allowedTools: schreibt ? [...werkzeuge, FRAGEN] : werkzeuge, permissionMode: 'dontAsk',
    ...(schreibt && {
      mcpServers: { buero: buero() },
      hooks: { PreToolUse: [{ matcher: 'Edit|Write', hooks: [reserviere], timeout: 90, onFailure: 'block' }] },
    }),
    ...(auftrag.form && { outputFormat: { type: 'json_schema', schema: auftrag.form } }),
    settingSources: [], persistSession: false,
    maxTurns: auftrag.maxRunden, maxBudgetUsd: auftrag.maxBudget,
    thinking: { type: 'adaptive', display: 'summarized' },
    env: {
      PATH: process.env.PATH, HOME: process.env.HOME, LANG: 'C.UTF-8',
      ANTHROPIC_BASE_URL: 'http://127.0.0.1:8080', ANTHROPIC_API_KEY: 'liegt-beim-vermittler',
      ANTHROPIC_DEFAULT_HAIKU_MODEL: 'claude-haiku-5-5', CLAUDE_CODE_MAX_OUTPUT_TOKENS: '32000',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
    },
    stderr: t => process.stderr.write(t),
  },
});

let ende = null;
try {
  for await (const m of strom) {
    if (m.type !== 'result') clearTimeout(schluss);
    if (m.type === 'system' && m.subtype === 'init') melde({ typ: 'start', modell: m.model, werkzeuge: m.tools });
    else if (m.type === 'assistant') {
      for (const b of m.message.content) {
        if (b.type === 'text' && b.text.trim()) melde({ typ: 'text', text: b.text });
        else if (b.type === 'thinking' && b.thinking?.trim()) melde({ typ: 'gedanke', text: b.thinking });
        else if (b.type === 'tool_use' && b.name !== FRAGEN && b.name !== 'StructuredOutput') melde({ typ: 'werkzeug', name: b.name, datei: b.input.file_path ? kurz(b.input.file_path) : '', was: String(b.input.command ?? b.input.pattern ?? '') });
      }
    } else if (m.type === 'user' && m.tool_use_result?.structuredPatch) {
      const r = m.tool_use_result;
      const zeilen = r.structuredPatch.length ? r.structuredPatch.flatMap(p => p.lines) : String(r.content ?? '').split('\n').map(z => `+${z}`);
      melde({ typ: 'diff', datei: kurz(r.filePath), zeilen: zeilen.slice(0, 400) });
    } else if (m.type === 'result') {
      ende = { typ: 'ende', ok: m.subtype === 'success' && !m.is_error, grund: m.subtype, text: m.result ?? (m.errors ?? []).join('\n'), daten: m.structured_output };
      // Kurz offen bleiben, falls gerade noch eine Nachricht unterwegs ist.
      schluss = setTimeout(() => { if (wartend.length) return; zu = true; wecke(); }, 1500);
    }
  }
} catch (e) {
  ende ??= { typ: 'ende', ok: false, grund: 'abbruch', text: String(e?.message ?? e) };
}
melde(ende ?? { typ: 'ende', ok: false, grund: 'abbruch', text: 'Ohne Ergebnis beendet' });
process.exitCode = 0;
setTimeout(() => process.exit(), 200);
