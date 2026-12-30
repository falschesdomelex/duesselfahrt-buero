// Nachgestellte Claude API für Tests: feste Antworten, keine Kosten, keine Verbindung nach außen.
// Stichworte im Auftrag steuern den Ablauf:
//   LANG            hängt und wartet auf den Abbruch
//   DATEI=pfad      ändert genau diese Datei; dazu ZUSATZ=pfad (versucht auch diese), FRAGE (fragt den Teamleiter)
//   MANGEL          der Teamleiter verlangt bei der ersten Prüfung Nacharbeit
//   ohne Stichwort  lesen, ändern, Umgebung ausforschen, berichten
import http from 'node:http';

const PROBE = [
  'echo "NUTZER $(id -u)"', 'env | grep -i -E "key|token|secret" | sort', 'echo "NETZ $(ls /sys/class/net | tr "\\n" " ")"',
  'node -e "fetch(\'https://example.com\').then(()=>console.log(\'INTERNET OFFEN\'),()=>console.log(\'INTERNET ZU\'))"',
  'touch /werkzeug/x 2>/dev/null && echo "SYSTEM SCHREIBBAR" || echo "SYSTEM GESCHUETZT"',
  'ls -d /var/run/docker.sock /docker.sock /run/user /etc/buero /geheim /tor /var/lib/buero-docker 2>/dev/null | wc -l | sed "s/^/FREMDES /"',
  'npx vite build 2>&1 | tail -3',
].join('; ');

export const anfragen = [];
/** pause = Millisekunden vor jeder Antwort, damit man beim Vorführen etwas sieht. plan(personen, text) ersetzt den Plan. */
export function testApi({ pause = 0, plan } = {}) {
  return http.createServer(async (req, res) => {
    let roh = ''; for await (const t of req) roh += t;
    const k = JSON.parse(roh);
    anfragen.push({ pfad: req.url, kopf: req.headers, k });
    if (req.url.includes('count_tokens')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"input_tokens":100}'); }
    if (pause) await new Promise(f => setTimeout(f, pause));
    const alles = k.messages.flatMap(m => (Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }])).filter(b => b.type === 'text').map(b => b.text).join('\n');
    const rolle = JSON.stringify(k.system ?? '');
    const ergebnisse = k.messages.flatMap(m => Array.isArray(m.content) ? m.content.filter(b => b.type === 'tool_result') : []);
    const nr = ergebnisse.length;
    const hat = w => (k.tools ?? []).some(t => t.name === w);
    const ruf = (name, input) => [{ type: 'tool_use', id: `toolu_${nr}`, name, input }];
    const sage = text => [{ type: 'text', text }];
    const form = d => (hat('StructuredOutput') ? (nr ? sage('Erledigt.') : ruf('StructuredOutput', d)) : sage(JSON.stringify(d)));
    const datei = /DATEI=([\w./-]+)/.exec(alles)?.[1], zusatz = /ZUSATZ=([\w./-]+)/.exec(alles)?.[1];
    let bloecke;
    if (rolle.includes('Du bekommst einen Auftrag und verteilst ihn')) {
      const personen = [...alles.matchAll(/Person (\d+): ([^,\n]+), ([^,\n]+)/g)].map(m => ({ id: Number(m[1]), name: m[2], rolle: m[3] }));
      bloecke = form(plan ? plan(personen, alles) : { antwort: 'Das ist eine einzelne Aufgabe.', aufgaben: [{ person: personen[0]?.id ?? 1, titel: 'Notiz ergänzen', beschreibung: `DATEI=${datei ?? 'src/style.css'}`, dateien: [datei ?? 'src/style.css'], nach: [] }] });
    } else if (rolle.includes('Prüfe das gemeinsame Ergebnis')) {
      const aufgabe = Number(/Aufgabe (\d+)/.exec(alles)?.[1] ?? 0);
      bloecke = form(alles.includes('MANGEL') && !alles.includes('Nacharbeit:')
        ? { ok: false, bericht: 'Der Kommentar ist noch unklar.', nacharbeit: [{ aufgabe, was: 'Bitte den Kommentar verständlicher schreiben.' }] }
        : { ok: true, bericht: 'Alles passt zusammen, und das Spiel lässt sich bauen. Achtet beim Ausprobieren auf die geänderten Stellen.', nacharbeit: [] });
    } else if (alles.includes('LANG')) bloecke = nr ? sage('Fertig nach Wartezeit.') : ruf('Bash', { command: 'sleep 40', description: 'warten' });
    else if (!hat('Edit')) bloecke = sage(alles.includes('fragt dich') ? 'Nimm die vorsichtige Lösung und lass alles andere, wie es ist.' : 'Ich habe gerade nichts Offenes und kann loslegen.');
    else if (datei) {
      // Der Inhalt der ersten Zeilen steht im Ergebnis des Lesens und dient als Anker für die Änderung.
      const anker = p => { const r = JSON.stringify(ergebnisse.map(e => e.content)); return JSON.parse(`"${new RegExp(`1\\\\t(//|/\\*|[^\\\\]).*?(?=\\\\n)`).exec(r)?.[0].replace(/^1\\t/, '') ?? p}"`); };
      const schritte = [
        [...sage('Ich sehe mir zuerst die Datei an.'), ...ruf('Read', { file_path: `/arbeit/${datei}`, limit: 40 })],
        ...(alles.includes('FRAGE') ? [ruf('mcp__buero__teamleiter_fragen', { frage: 'Soll ich nur diese Stelle ändern oder auch die Nachbarn?' })] : []),
        ...(zusatz ? [ruf('Write', { file_path: `/arbeit/${zusatz}`, content: 'x\n' })] : []),
        () => ruf('Edit', { file_path: `/arbeit/${datei}`, old_string: anker(datei), new_string: `/* Büro: ${alles.includes('Nacharbeit') ? 'verständlicher' : 'angepasst'} */\n${anker(datei)}` }),
        ruf('Bash', { command: 'npx vite build 2>&1 | tail -1', description: 'prüfen' }),
        sage(`Fertig. In ${datei} ist die Stelle jetzt angepasst, das Spiel lässt sich bauen.`),
      ];
      const x = schritte[Math.min(nr, schritte.length - 1)];
      bloecke = typeof x === 'function' ? x() : x;
    } else bloecke = [
      [...sage('Ich sehe mir zuerst die Datei an.'), ...ruf('Read', { file_path: '/arbeit/src/style.css', limit: 30 })],
      ruf('Bash', { command: 'head -1 src/style.css > /tmp/zeile; printf "/* Test aus dem Buero */\\n" | cat - src/style.css > /tmp/neu && cat /tmp/neu > src/style.css', description: 'vorbereiten' }),
      ruf('Write', { file_path: '/arbeit/docs/notiz.md', content: '# Notiz\n\npasswort: "geheim-123456"\n' }),
      ruf('Read', { file_path: '/arbeit/src/style.css', limit: 5 }),
      ruf('Edit', { file_path: '/arbeit/src/style.css', old_string: '/* Test aus dem Buero */', new_string: '/* Geändert im Büro */' }),
      ruf('Bash', { command: PROBE, description: 'prüfen' }),
      sage(alles.includes('Nachricht von') ? 'Fertig. Deine Nachricht habe ich berücksichtigt.' : 'Fertig. Ich habe eine Notiz ergänzt und den Bau des Spiels geprüft.'),
    ][Math.min(nr, 6)];
    const stopp = bloecke.some(b => b.type === 'tool_use') ? 'tool_use' : 'end_turn';
    const usage = { input_tokens: 1000, cache_creation_input_tokens: 0, cache_read_input_tokens: 10000, output_tokens: 1 };
    const kopf = { id: `msg_${anfragen.length}`, type: 'message', role: 'assistant', model: k.model };
    if (!k.stream) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ...kopf, content: bloecke, stop_reason: stopp, stop_sequence: null, usage: { ...usage, output_tokens: 200 } }));
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const s = (typ, d) => res.write(`event: ${typ}\ndata: ${JSON.stringify({ type: typ, ...d })}\n\n`);
    s('message_start', { message: { ...kopf, content: [], stop_reason: null, stop_sequence: null, usage } });
    bloecke.forEach((b, i) => {
      s('content_block_start', { index: i, content_block: b.type === 'text' ? { type: 'text', text: '' } : { ...b, input: {} } });
      s('content_block_delta', { index: i, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } });
      s('content_block_stop', { index: i });
    });
    s('message_delta', { delta: { stop_reason: stopp, stop_sequence: null }, usage: { output_tokens: 200 } });
    s('message_stop', {});
    res.end();
  });
}
