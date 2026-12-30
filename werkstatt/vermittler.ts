// Vermittlungsdienst: einziger Ort, an dem der API-Key benutzt wird. Prüft vor jeder Anfrage Not-Aus und Limit
// und zählt danach die Kosten anhand der Tokenzahlen aus der Antwort.
import http from 'node:http';
import fs from 'node:fs';

interface Preis { ein: number; aus: number; lesen: number; s5: number; s60: number }
/** Dollar je Million Tokens, Stand 30.12.2026: platform.claude.com/docs/en/about-claude/pricing */
export const PREISE: Record<string, Preis> = {
  'claude-opus-5-6': { ein: 4, aus: 20, lesen: 0.2, s5: 5, s60: 8 },
  'claude-sonnet-5-6': { ein: 2, aus: 10, lesen: 0.1, s5: 2.5, s60: 4 },
  // Haiku kostet ab 100.000 Tokens mehr. Gerechnet wird immer mit dem höheren Preis.
  'claude-haiku-5-5': { ein: 0.5, aus: 2.5, lesen: 0.05, s5: 0.625, s60: 1 },
};
const TEUER: Preis = { ein: 5, aus: 25, lesen: 0.5, s5: 6.25, s60: 10 };

export function kostenVon(modell: string, u: any): number {
  const p = PREISE[modell] ?? TEUER, z = (w: unknown) => (typeof w === 'number' && w > 0 ? w : 0);
  const s60 = z(u?.cache_creation?.ephemeral_1h_input_tokens), s5 = Math.max(0, z(u?.cache_creation_input_tokens) - s60);
  return (z(u?.input_tokens) * p.ein + s5 * p.s5 + s60 * p.s60 + z(u?.cache_read_input_tokens) * p.lesen + z(u?.output_tokens) * p.aus) / 1e6;
}

/** Monatsverbrauch und Not-Aus, dauerhaft gespeichert. */
export class Kasse {
  private pfad: string; private jetzt: () => Date;
  private d = { monat: '', verbraucht: 0, notaus: false };
  private reserviert = 0;
  private jeAuftrag = new Map<number, number>();
  private jeGruppe = new Map<number, number>();
  limit: number; limitAuftrag: number;

  constructor(pfad: string, limit: number, limitAuftrag: number, jetzt = () => new Date()) {
    this.pfad = pfad; this.limit = limit; this.limitAuftrag = limitAuftrag; this.jetzt = jetzt;
    // Eine beschädigte Datei darf das Limit nicht zurücksetzen: dann startet der Dienst nicht.
    if (fs.existsSync(pfad)) this.d = { ...this.d, ...JSON.parse(fs.readFileSync(pfad, 'utf8')) };
    this.monat();
  }
  private sichern() {
    fs.writeFileSync(`${this.pfad}.neu`, JSON.stringify(this.d));
    fs.renameSync(`${this.pfad}.neu`, this.pfad);
  }
  private monat() {
    const m = this.jetzt().toISOString().slice(0, 7);
    if (this.d.monat !== m) { this.d.monat = m; this.d.verbraucht = 0; this.sichern(); }
  }
  stand() { this.monat(); return { monat: this.d.monat, verbraucht: this.d.verbraucht, limit: this.limit }; }
  get notaus() { return this.d.notaus; }
  notausSetzen(an: boolean) { this.d.notaus = an; this.sichern(); }
  auftrag(id: number) { return this.jeAuftrag.get(id) ?? 0; }

  /**
   * Hält den höchstmöglichen Preis der Anfrage frei, damit das Limit auch bei parallelen Anfragen hält.
   * Das Limit je Auftrag gilt für alle Aufgaben einer Gruppe zusammen.
   */
  reservieren(hoechstens: number, gruppe: number): string | null {
    this.monat();
    if (this.d.notaus) return 'Not-Aus ist aktiv.';
    if (this.d.verbraucht + this.reserviert + hoechstens > this.limit) return 'Das Monatslimit ist erreicht.';
    if ((this.jeGruppe.get(gruppe) ?? 0) + hoechstens > this.limitAuftrag) return 'Das Limit für diesen Auftrag ist erreicht.';
    this.reserviert += hoechstens;
    return null;
  }
  buchen(id: number, hoechstens: number, wirklich: number, gruppe: number) {
    this.monat();
    this.reserviert = Math.max(0, this.reserviert - hoechstens);
    this.d.verbraucht += wirklich;
    this.jeAuftrag.set(id, this.auftrag(id) + wirklich);
    this.jeGruppe.set(gruppe, (this.jeGruppe.get(gruppe) ?? 0) + wirklich);
    this.sichern();
  }
}

export interface VermittlerOptionen {
  kasse: Kasse; schluessel: () => string | null; ziel: string;
  gebucht: (auftrag: number) => void; protokoll?: (text: string) => void;
}

const KOPF_WEITER = ['anthropic-version', 'anthropic-beta', 'content-type', 'user-agent', 'accept'];
const fehlerText = (art: string, text: string) => JSON.stringify({ type: 'error', error: { type: art, message: text } });

/** Werkzeuge oder Quellen, mit denen die API selbst ins Internet greifen würde. */
export function verboten(k: any): string | null {
  if (typeof k?.model !== 'string' || !PREISE[k.model]) return `Modell nicht freigegeben: ${String(k?.model).slice(0, 60)}`;
  for (const f of ['mcp_servers', 'container', 'speed', 'inference_geo']) if (k[f] != null) return `Feld nicht freigegeben: ${f}`;
  for (const w of Array.isArray(k.tools) ? k.tools : []) {
    if (w?.type != null && w.type !== 'custom') return `Werkzeug nicht freigegeben: ${String(w.type).slice(0, 60)}`;
  }
  const stapel: any[] = [k.messages, k.system];
  while (stapel.length) {
    const w = stapel.pop();
    if (Array.isArray(w)) { for (const x of w) stapel.push(x); continue; }
    if (!w || typeof w !== 'object') continue;
    if (w.source?.type === 'url') return 'Quellen aus dem Internet sind nicht freigegeben.';
    if (w.content && typeof w.content === 'object') stapel.push(w.content);
  }
  return null;
}

/** Ein eigener Zugang je Auftrag, damit Kosten immer dem richtigen Auftrag zugeordnet werden. */
export function erstelleVermittler(o: VermittlerOptionen, auftrag: number, gruppe = auftrag) {
  const laufend = new Set<AbortController>();
  const server = http.createServer(async (req, res) => {
    const absage = (code: number, art: string, text: string) => {
      o.protokoll?.(`Auftrag ${auftrag}: ${code} ${text}`);
      if (res.headersSent) return res.end();
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(fehlerText(art, text));
    };
    const pfad = (req.url ?? '').split('?')[0];
    if (req.method !== 'POST' || (pfad !== '/v1/messages' && pfad !== '/v1/messages/count_tokens')) {
      return absage(404, 'not_found_error', `Weg nicht freigegeben: ${req.method} ${pfad.slice(0, 80)}`);
    }
    const teile: Buffer[] = [];
    let groesse = 0;
    try {
      for await (const t of req) { groesse += t.length; if (groesse > 32e6) return absage(413, 'request_too_large', 'Anfrage zu groß.'); teile.push(t); }
    } catch { return; }
    const roh = Buffer.concat(teile);
    let k: any;
    try { k = JSON.parse(roh.toString('utf8')); } catch { return absage(400, 'invalid_request_error', 'Kein gültiges JSON.'); }
    const nein = verboten(k);
    if (nein) return absage(400, 'invalid_request_error', nein);
    const schluessel = o.schluessel();
    if (!schluessel) return absage(401, 'authentication_error', 'Auf dem Server ist noch kein API-Key hinterlegt.');

    const zaehlt = pfad === '/v1/messages', p = PREISE[k.model];
    const einMax = (groesse / 2.5) * p.s60 / 1e6;
    const hoechstens = zaehlt ? einMax + (Number(k.max_tokens) || 0) * p.aus / 1e6 : 0;
    const grund = o.kasse.reservieren(hoechstens, gruppe);
    if (grund) return absage(400, 'invalid_request_error', grund);

    const ab = new AbortController();
    laufend.add(ab);
    res.on('close', () => ab.abort());
    let verbrauch: any = null, modell = k.model, erreicht = false, fertig = false, zeichen = 0;
    try {
      const kopf: Record<string, string> = { 'x-api-key': schluessel, 'accept-encoding': 'identity' };
      for (const n of KOPF_WEITER) { const w = req.headers[n]; if (typeof w === 'string') kopf[n] = w; }
      const antwort = await fetch(o.ziel + req.url, { method: 'POST', headers: kopf, body: roh, signal: ab.signal });
      erreicht = antwort.ok;
      const zurueck: Record<string, string> = {};
      antwort.headers.forEach((w, n) => { if (/^(content-type|retry-after|request-id|x-should-retry|anthropic-ratelimit-.*)$/.test(n)) zurueck[n] = w; });
      res.writeHead(antwort.status, zurueck);
      const lese = (text: string) => {
        let d: any; try { d = JSON.parse(text); } catch { return; }
        if (d.type === 'message') { verbrauch = d.usage; modell = d.model ?? modell; fertig = true; }
        if (d.type === 'message_start') { verbrauch = { ...d.message?.usage }; modell = d.message?.model ?? modell; }
        if (d.type === 'message_delta') { for (const [n, w] of Object.entries(d.usage ?? {})) if (w != null) verbrauch = { ...verbrauch, [n]: w }; fertig = true; }
        if (d.type === 'content_block_delta') zeichen += text.length;
      };
      const sse = (antwort.headers.get('content-type') ?? '').includes('event-stream');
      const leser = new TextDecoder();
      let rest = '';
      for await (const t of antwort.body ?? []) {
        res.write(t);
        rest += leser.decode(t as Uint8Array, { stream: true });
        if (!sse) continue;
        const zeilen = rest.split('\n');
        rest = zeilen.pop()!;
        for (const z of zeilen) if (z.startsWith('data:')) lese(z.slice(5));
      }
      if (!sse) lese(rest);
      res.end();
    } catch {
      if (!ab.signal.aborted) absage(502, 'api_error', 'Die Claude API ist gerade nicht erreichbar.'); else res.end();
    } finally {
      laufend.delete(ab);
      if (zaehlt) {
        let betrag = 0;
        if (fertig) betrag = kostenVon(modell, verbrauch);
        // Abgebrochen: Eingabe wie gemeldet, sonst geschätzt; Ausgabe vorsichtig aus der Zeichenzahl.
        else if (verbrauch) betrag = kostenVon(modell, { ...verbrauch, output_tokens: Math.max(verbrauch.output_tokens ?? 0, zeichen / 2.5) });
        else if (erreicht) betrag = einMax;
        o.kasse.buchen(auftrag, hoechstens, betrag, gruppe);
        o.gebucht(auftrag);
      }
    }
  });
  server.requestTimeout = 0;
  return {
    server,
    abbrechen: () => { for (const a of laufend) a.abort(); server.close(); server.closeAllConnections(); },
  };
}
