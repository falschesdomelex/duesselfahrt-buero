// Echter Betrieb: gibt Aufträge an die Werkstatt weiter und übersetzt deren Meldungen in den Zustand des Büros.
// Das Portal selbst kennt weder den API-Key noch die Container.
import http from 'node:http';
import { zufallsAussehen, zufallsName } from './aussehen.ts';
import { plausch, RATLOS } from './plausch.ts';
import { passend, voll, type Ausgang, type Betrieb, type Selbst } from './simulation.ts';
import type { Agent, Auftrag, DiffZeile, Ergebnis, Konto, Speicher } from './speicher.ts';

const SCHRITTE = ['Auftrag lesen', 'Code ansehen', 'Ändern', 'Prüfen', 'Bericht schreiben'];
const GRUENDE: Record<string, string> = {
  error_max_budget_usd: 'Das Budget für diesen Auftrag ist aufgebraucht',
  error_max_turns: 'Der Auftrag brauchte zu viele Arbeitsschritte',
  zeit: 'Nach 45 Minuten beendet', platz: 'Zu viele Daten erzeugt', 'abbruch-chef': 'Von euch abgebrochen',
};
// Wie viel gleichzeitig läuft. Planen und Prüfen teilen sich einen Platz, damit für Gespräche und Rückfragen immer einer frei bleibt.
const PLATZ: Record<string, 'arbeit' | 'leitung' | 'gespraech'> = { arbeit: 'arbeit', plan: 'leitung', pruefung: 'leitung', gespraech: 'gespraech' };
const PLAETZE = { arbeit: 3, leitung: 1, gespraech: 1 };
const kuerze = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t);

/** Hat an diesem Lauf schon jemand gearbeitet? */
export const begonnen = (x: Auftrag) => x.status !== 'offen' || x.runde > 0 || x.kosten > 0;

export class Echtbetrieb implements Betrieb {
  readonly test = false;
  private s: Speicher; private aus: Ausgang; private sockel: string;
  private verbunden = false; private schluessel = false; private zu = false; private startet = false; private nochmal = false;
  private strom: http.ClientRequest | null = null; private uhr: NodeJS.Timeout; private neu: NodeJS.Timeout | null = null;
  private antwortet = new Set<number>();
  /** Zuletzt gemeldeter Betrag je Lauf. Beginnt ein Lauf neu, zählt auch die Werkstatt wieder von null. */
  private gemeldet = new Map<number, number>();

  constructor(s: Speicher, aus: Ausgang, sockel: string) {
    this.s = s; this.aus = aus; this.sockel = sockel;
    this.verbinde();
    this.uhr = setInterval(() => void this.abgleich(), 15_000);
    this.uhr.unref();
  }
  beenden() { this.zu = true; clearInterval(this.uhr); if (this.neu) clearTimeout(this.neu); this.strom?.destroy(); }
  takt() {}

  hinweis(): string {
    if (!this.verbunden) return 'Die Werkstatt ist gerade nicht erreichbar. Aufträge warten so lange.';
    if (!this.schluessel) return `Noch ohne API-Guthaben: ${this.inhaber()} bestätigt jeden Auftrag und startet ihn dann mit Claude auf dem eigenen PC.`;
    if (Number(this.s.wert('kosten', '0')) >= Number(this.s.wert('limit', '20'))) return 'Das Monatslimit ist erreicht. Aufträge warten bis zum nächsten Monat.';
    return '';
  }

  // ---- Verbindung zur Werkstatt
  private ruf(methode: string, weg: string, d?: unknown): Promise<{ code: number; d: any }> {
    return new Promise((ok, nein) => {
      const r = http.request({ socketPath: this.sockel, path: weg, method: methode, timeout: 20_000 }, a => {
        let t = '';
        a.setEncoding('utf8').on('data', x => { t += x; }).on('end', () => { try { ok({ code: a.statusCode ?? 0, d: JSON.parse(t) }); } catch (e) { nein(e); } });
      });
      r.on('timeout', () => r.destroy(new Error('Zeitüberschreitung'))).on('error', nein);
      r.end(d === undefined ? undefined : JSON.stringify(d));
    });
  }
  private verbinde() {
    if (this.zu) return;
    const [start, ab] = this.s.wert('werkstatt_ab', ':0').split(':');
    let beendet = false;
    const wieder = () => {
      if (beendet || this.zu) return;
      beendet = true;
      this.verbindung(false);
      this.neu = setTimeout(() => this.verbinde(), 2000);
      this.neu.unref();
    };
    this.strom = http.get({ socketPath: this.sockel, path: `/strom?start=${start}&ab=${ab}` }, a => {
      let rest = '';
      a.setEncoding('utf8').on('data', t => {
        rest += t;
        const zeilen = rest.split('\n');
        rest = zeilen.pop()!;
        for (const z of zeilen) if (z) { try { this.empfange(JSON.parse(z)); } catch (e) { console.error('Werkstatt-Meldung:', e); } }
      }).on('close', wieder).on('error', wieder);
    }).on('error', wieder);
  }
  private verbindung(an: boolean) { if (this.verbunden !== an) { this.verbunden = an; this.aus.betrieb(); } }

  private standNeu(d: any) {
    const vorher = this.hinweis();
    this.schluessel = d.schluessel === true;
    this.kostenNeu(d.kosten);
    // Im Zweifel bleibt alles angehalten: Not-Aus gilt, sobald eine der beiden Seiten ihn kennt.
    const hier = this.s.wert('notaus', '0') === '1';
    if (d.notaus && !hier) { this.s.wertSetzen('notaus', '1'); this.aus.notaus(true); }
    if (!d.notaus && hier) void this.ruf('POST', '/notaus', { aktiv: true }).catch(() => {});
    if (vorher !== this.hinweis()) this.aus.betrieb();
  }
  private kostenNeu(k: any) {
    if (typeof k?.verbraucht !== 'number' || typeof k?.limit !== 'number') return;
    this.s.wertSetzen('kosten', k.verbraucht.toFixed(6));
    this.s.wertSetzen('limit', String(k.limit));
    this.aus.kosten();
  }
  /** Findet Aufträge, deren Ende verpasst wurde, und stößt Wartendes an. */
  private async abgleich() {
    if (!this.verbunden) return;
    try {
      const { d } = await this.ruf('GET', '/stand');
      this.standNeu(d);
      if (this.startet) return;
      for (const a of this.s.laufende()) if (!d.laufend.includes(a.id)) this.ende(a, { ok: false, grund: 'neustart' });
      await this.weiter();
    } catch { /* der Strom meldet die Trennung */ }
  }

  // ---- Meldungen der Werkstatt
  private empfange(e: any) {
    if (e.typ === 'stand') {
      this.verbindung(true);
      this.standNeu(e);
      const t = setTimeout(() => void this.abgleich(), 700); t.unref();
      return;
    }
    if (typeof e.nr === 'number') this.s.wertSetzen('werkstatt_ab', `${e.start}:${e.nr}`);
    const auftrag = this.s.auftrag(Number(e.auftrag) || null);
    if (e.typ === 'kosten') { this.kostenNeu(e.kosten); if (auftrag && typeof e.betrag === 'number') this.kostenLauf(auftrag, e.betrag); return; }
    if (!auftrag || auftrag.status !== 'laeuft' || auftrag.agent_id == null) return;
    const a = this.s.agent(auftrag.agent_id);
    if (!a) return;
    if (e.typ === 'ende') return this.ende(auftrag, e);
    if (e.typ === 'angekommen') { this.antwortet.add(auftrag.id); this.notiz(a, 'info', 'Neue Nachricht gelesen'); return; }
    if (e.typ === 'text') {
      if (this.antwortet.delete(auftrag.id)) this.sage(a, e.text, auftrag.gruppe);
      else this.notiz(a, 'text', kuerze(e.text, 500));
      return;
    }
    if (e.typ === 'frage') return this.rueckfrage(auftrag, a, e);
    if (e.typ === 'belegt') { const wer = this.s.auftrag(e.von ?? null)?.agent_id; return this.notiz(a, 'info', wer != null && this.s.agent(wer) ? `${e.datei} ist belegt, dort arbeitet ${voll(this.s.agent(wer)!)}` : `${e.datei} wurde inzwischen geändert`); }
    if (e.typ === 'gedanke') return this.notiz(a, 'gedanke', kuerze(e.text, 300));
    if (auftrag.nur_lesen) { if (e.typ === 'werkzeug') this.notiz(a, 'schritt', this.beschreibe(e)); return; }
    if (e.typ === 'werkzeug') {
      const aendert = e.name === 'Edit' || e.name === 'Write';
      const nr = Math.max(a.schritt_nr, aendert ? 2 : e.name === 'Bash' && a.schritt_nr >= 2 ? 3 : 1);
      this.s.agentAendern(a.id, { schritt_nr: aendert ? 2 : nr, ...(e.datei && { datei: e.datei }) });
      this.notiz(a, 'schritt', this.beschreibe(e));
    } else if (e.typ === 'diff') {
      const alt = a.diff.length + e.zeilen.length > 500 ? [] : a.diff;
      this.s.agentAendern(a.id, { diff: [...alt, ['@', e.datei] as DiffZeile, ...e.zeilen] });
    } else return;
    this.aus.agent(a.id);
  }
  private beschreibe(e: any): string {
    if (e.name === 'Read') return `Liest ${e.datei}`;
    if (e.name === 'Edit' || e.name === 'Write') return `Ändert ${e.datei}`;
    if (e.name === 'Glob' || e.name === 'Grep') return `Sucht nach ${kuerze(e.was, 100)}`;
    return `Führt aus: ${kuerze(e.was.replace(/\s+/g, ' '), 160)}`;
  }

  private ende(lauf: Auftrag, e: any) {
    this.antwortet.delete(lauf.id);
    const a = lauf.agent_id == null ? null : this.s.agent(lauf.agent_id), nr = lauf.gruppe ?? lauf.id;
    if (typeof e.betrag === 'number') this.kostenLauf(lauf, e.betrag);
    if (e.grund === 'notaus' || e.grund === 'neustart') {
      // Die Frage stellt sich neu, wenn die Aufgabe neu beginnt.
      this.s.auftragStatus(lauf.id, lauf.antwort ? 'fehler' : 'offen', lauf.agent_id);
      if (a && !a.leitung) {
        this.notiz(a, 'info', lauf.art === 'arbeit' ? `Auftrag #${nr} angehalten, er beginnt später von vorn` : 'Gespräch angehalten');
        if (lauf.art === 'arbeit') this.s.agentAendern(a.id, { status: 'wartet', auftrag_id: null, schritt_nr: 0, schritte: [], datei: '', diff: [], hinweis: 'Angehalten' });
        else this.ruhe(a);
      }
    } else {
      const grund = GRUENDE[e.grund] ?? kuerze(e.text || 'Unbekannter Fehler', 300);
      this.s.auftragStatus(lauf.id, e.ok ? 'fertig' : 'fehler', lauf.agent_id);
      if (lauf.art === 'gespraech') this.gespraechEnde(lauf, a, e, grund);
      else {
        const g = this.s.auftrag(lauf.gruppe);
        if (lauf.art === 'arbeit' && a) {
          this.s.agentAendern(a.id, { status: e.ok ? 'fertig' : 'fehler', hinweis: e.ok ? '' : grund, schritt_nr: e.ok ? SCHRITTE.length - 1 : a.schritt_nr, ...(e.ergebnis && { diff: e.ergebnis.diff }) });
          this.notiz(a, e.ok ? 'fertig' : 'fehler', e.ok ? `Auftrag #${nr} abgeschlossen` : grund);
        }
        // Ein abgebrochener Auftrag geht nicht weiter, auch wenn noch Meldungen eintreffen.
        if (g && g.status === 'laeuft') {
          if (e.grund === 'abbruch-chef') this.schluss(g, `Auftrag #${g.id} ist abgebrochen. Davon wird nichts übernommen.`);
          else if (lauf.art === 'plan') this.planEnde(g, e);
          else if (lauf.art === 'arbeit') this.arbeitEnde(g, lauf, a, e, grund);
          else this.pruefungEnde(g, lauf, e, grund);
        }
      }
    }
    if (a && !a.leitung) this.aus.agent(a.id);
    this.leitungNeu();
    this.aus.auftraege();
    void this.weiter();
  }
  /** Nach einem Gespräch zurück in den Zustand davor. */
  private ruhe(a: Agent) {
    const st = this.s.auftrag(a.auftrag_id)?.status;
    this.s.agentAendern(a.id, { status: st === 'fertig' ? 'fertig' : st === 'fehler' ? 'fehler' : 'wartet', hinweis: st === 'fehler' ? 'Letzter Auftrag nicht abgeschlossen' : '' });
  }
  private kostenLauf(lauf: Auftrag, betrag: number) {
    const vorher = this.gemeldet.get(lauf.id) ?? lauf.kosten, dazu = betrag >= vorher ? betrag - vorher : betrag;
    this.gemeldet.set(lauf.id, betrag);
    if (dazu <= 0) return;
    this.s.auftragAendern(lauf.id, { kosten: lauf.kosten + dazu });
    this.s.buche({ lauf: lauf.id, gruppe: lauf.gruppe, agent: lauf.agent_id, von: this.s.auftrag(lauf.gruppe)?.von ?? lauf.von, betrag: dazu });
    if (lauf.gruppe) this.s.auftragAendern(lauf.gruppe, { kosten: this.s.kinder(lauf.gruppe).reduce((n, k) => n + k.kosten, 0) });
  }
  private inhaber() { return this.s.konten().find(k => k.rolle === 'inhaber')?.name ?? 'der Inhaber'; }

  // ---- Der Weg eines Auftrags: planen, arbeiten, prüfen, freigeben
  /** Direkt an einen Agent: gleich eine Aufgabe. An den Teamleiter: erst ein Plan. */
  private beginne(g: Auftrag) {
    const ziel = g.agent_id == null ? null : this.s.agent(g.agent_id);
    if (ziel && !ziel.leitung) this.s.auftragNeu(kuerze(g.titel, 140), g.von, ziel.id, { art: 'arbeit', gruppe: g.id, text: g.titel });
    else this.s.auftragNeu(`Plan für Auftrag #${g.id}`, g.von, this.s.leitung().id, { art: 'plan', gruppe: g.id });
    this.s.auftragStatus(g.id, 'laeuft', null);
  }
  private planEnde(g: Auftrag, e: any) {
    const l = this.s.leitung(), p = e.ok ? e.daten : null;
    if (p && !p.aufgaben.length) return this.schluss(g, p.antwort || 'Dazu ist keine Änderung nötig.', 'fertig');
    const aufgaben: any[] = p?.aufgaben ?? [{ person: 0, titel: kuerze(g.titel, 100), beschreibung: g.titel, dateien: [], nach: [] }];
    const ids: number[] = [], zeilen: string[] = [];
    for (const x of aufgaben) {
      const wer = this.s.agents().find(a => a.id === x.person && !a.leitung) ?? passend(this.s, `${x.titel} ${x.beschreibung}`);
      const k = this.s.auftragNeu(x.titel, `${voll(l)} für ${g.von}`, wer?.id ?? null, {
        art: 'arbeit', gruppe: g.id, dateien: x.dateien, nach: x.nach.map((n: number) => ids[n - 1]).filter(Boolean),
        text: p ? `${x.beschreibung}\n\nDas gehört zu diesem Auftrag von ${g.von}:\n${g.titel}` : g.titel,
      });
      ids.push(k.id);
      zeilen.push(`${wer ? voll(wer) : 'Noch offen'}: ${x.titel}`);
      if (wer) this.aus.agent(wer.id);
    }
    this.sage(l, p ? `${p.antwort}\n\n${zeilen.join('\n')}` : `Auftrag #${g.id} geht ohne Aufteilung an ${zeilen[0].split(':')[0]}.`, g.id);
  }
  private arbeitEnde(g: Auftrag, lauf: Auftrag, a: Agent | null, e: any, grund: string) {
    if (e.ergebnis) this.s.auftragErgebnis(lauf.id, { ergebnis: e.ergebnis });
    this.s.auftragAendern(lauf.id, { bericht: e.ok ? e.text || 'Fertig.' : `Nicht fertig geworden: ${grund}` });
    if (a) this.sage(a, e.ok ? e.text || 'Fertig.' : `Ich bin mit „${lauf.titel}“ nicht fertig geworden: ${grund}.`, g.id);
    if (!e.ok) {
      // Der Teamleiter hilft einmal weiter. Bei aufgebrauchtem Budget wäre das nur teurer.
      if (lauf.runde === 0 && e.grund !== 'error_max_budget_usd') {
        this.s.auftragStatus(lauf.id, 'offen', lauf.agent_id);
        this.s.auftragAendern(lauf.id, { runde: 1, text: `${lauf.text}\n\nHinweis vom Teamleiter: Der erste Versuch endete vorzeitig (${grund}). Was davon schon geändert war, ist in deiner Kopie. Sieh nach, was noch fehlt, und mach nur das zu Ende.` });
        this.sage(this.s.leitung(), 'Ich habe es mir angesehen. Bitte setz da neu an, wo du aufgehört hast, und mach nur den Rest zu Ende.', g.id, a);
        return;
      }
      // Was darauf aufbaut, hat keine Grundlage mehr.
      for (const k of this.s.kinder(g.id, 'arbeit')) if (k.status === 'offen') this.s.auftragAendern(k.id, { status: 'fehler', bericht: 'Nicht begonnen, weil eine andere Aufgabe gescheitert ist' });
    }
    const alle = this.s.kinder(g.id, 'arbeit');
    if (alle.some(k => k.status === 'offen' || k.status === 'laeuft')) return;
    if (alle.some(k => k.ergebnis)) { this.s.auftragNeu(`Prüfung von Auftrag #${g.id}`, g.von, this.s.leitung().id, { art: 'pruefung', gruppe: g.id }); return; }
    const gut = alle.every(k => k.status === 'fertig');
    this.schluss(g, gut ? `Auftrag #${g.id} ist erledigt. Am Spiel wurde nichts geändert.` : `Auftrag #${g.id} hat nicht geklappt. Am Spiel wurde nichts geändert.`, gut ? 'fertig' : 'fehler');
  }
  private pruefungEnde(g: Auftrag, lauf: Auftrag, e: any, grund: string) {
    const l = this.s.leitung(), alle = this.s.kinder(g.id, 'arbeit'), gescheitert = alle.some(k => k.status === 'fehler');
    if (!e.ergebnis) {
      if (this.s.kinder(g.id, 'pruefung').length < 2) { this.s.auftragNeu(lauf.titel, g.von, l.id, { art: 'pruefung', gruppe: g.id }); return; }
      return this.schluss(g, `Das Ergebnis von Auftrag #${g.id} konnte ich nicht prüfen: ${grund}. Es wird nichts übernommen.`);
    }
    const u = e.ok ? e.daten : null, bau: string = e.ergebnis.bau ?? '', gut = !!u?.ok && !bau && !gescheitert;
    if (!gut && !gescheitert && g.runde === 0 && (u || bau)) {
      const maengel: { aufgabe: number; was: string }[] = (u?.nacharbeit ?? []).filter((n: any) => alle.some(k => k.id === n.aufgabe));
      if (!maengel.length) maengel.push({ aufgabe: alle.at(-1)!.id, was: bau ? 'Das Spiel lässt sich mit den Änderungen nicht bauen.' : u.bericht });
      this.s.auftragAendern(g.id, { runde: 1 });
      const vorher: number[] = [];
      for (const m of maengel) {
        const k = alle.find(x => x.id === m.aufgabe)!, wer = (k.agent_id != null && this.s.agent(k.agent_id)) || passend(this.s, k.titel);
        // Nacheinander: Bei Nacharbeit geht es oft um dieselben Dateien.
        vorher.push(this.s.auftragNeu(kuerze(`Nacharbeit: ${k.titel}`, 140), `${voll(l)} für ${g.von}`, wer?.id ?? null, {
          art: 'arbeit', gruppe: g.id, dateien: k.dateien, nach: vorher.slice(-1),
          text: `Bei der Prüfung ist etwas aufgefallen, bitte bessere nach:\n${m.was}${bau ? `\n\nMeldung beim Bauen:\n${bau}` : ''}\n\nDie bisherigen Änderungen sind schon in deiner Kopie. Die ursprüngliche Aufgabe war:\n${k.text}`,
        }).id);
        this.sage(l, `Bei Auftrag #${g.id} fehlt noch etwas: ${m.was}`, g.id, wer || null);
      }
      return;
    }
    const n = e.ergebnis.dateien.length, inhaber = this.inhaber();
    const hinweis = [
      !u && `Auftrag #${g.id} liegt bereit, aber ich konnte ihn nicht selbst prüfen (${grund}).`,
      u && (gut ? u.bericht : `Achtung, noch nicht alles in Ordnung: ${u.bericht}`),
      bau && 'Das Spiel lässt sich damit nicht bauen, ich rate von der Übernahme ab.',
      gescheitert && 'Ein Teil des Auftrags wurde nicht fertig.',
    ].filter(Boolean).join(' ');
    this.s.auftragErgebnis(g.id, { freigabe: 'offen', ergebnis: { ...e.ergebnis, pruefung: { ok: gut, bericht: hinweis } } });
    this.schluss(g, `${gut ? `Auftrag #${g.id} ist fertig und geprüft. ` : ''}${hinweis}\n\n${n === 1 ? 'Eine geänderte Datei liegt' : `${n} geänderte Dateien liegen`} zur Freigabe bereit. ${inhaber} kann das Ergebnis ansehen und übernehmen.`, gescheitert ? 'fehler' : 'fertig');
  }
  /** Beendet einen Auftrag und alles, was dazu noch wartet oder läuft. */
  private schluss(g: Auftrag, text: string, status: 'fertig' | 'fehler' = 'fehler') {
    this.s.auftragStatus(g.id, status, null);
    for (const k of this.s.kinder(g.id)) {
      if (k.status === 'offen') { this.s.auftragStatus(k.id, 'fehler', k.agent_id); if (k.agent_id != null) this.aus.agent(k.agent_id); }
      else if (k.status === 'laeuft' && k.art === 'selbst') this.s.auftragStatus(k.id, status, null);
      else if (k.status === 'laeuft') void this.ruf('POST', '/abbruch', { id: k.id }).catch(() => {});
    }
    this.sage(this.s.leitung(), text, g.id);
  }
  private gespraechEnde(lauf: Auftrag, a: Agent | null, e: any, grund: string) {
    if (lauf.antwort) {
      const [ziel, frage] = lauf.antwort.split(':').map(Number), fragt = this.s.auftrag(ziel);
      const text = e.ok && e.text ? e.text : 'Ich kann es mir gerade nicht ansehen. Entscheide selbst, nimm den vorsichtigsten Weg und schreib es in deinen Bericht.';
      this.sage(this.s.leitung(), text, fragt?.gruppe ?? null, fragt?.agent_id == null ? null : this.s.agent(fragt.agent_id));
      void this.ruf('POST', '/antwort', { id: ziel, frage, text }).catch(() => {});
      return;
    }
    if (!a) return;
    if (!a.leitung) this.ruhe(a);
    this.sage(a, e.ok ? e.text : `Ich konnte gerade nicht antworten: ${grund}.`);
  }
  /** Ein Agent kommt nicht weiter und fragt den Teamleiter. Er wartet, bis die Antwort da ist. */
  private rueckfrage(lauf: Auftrag, a: Agent, e: any) {
    const l = this.s.leitung();
    this.sage(a, e.text, lauf.gruppe, l);
    this.notiz(a, 'hilfe', 'Fragt den Teamleiter');
    this.s.auftragNeu(kuerze(e.text, 140), voll(a), l.id, { art: 'gespraech', antwort: `${lauf.id}:${e.frage}`, text: `${voll(a)} (${a.rolle}) arbeitet gerade an dieser Aufgabe:\n${lauf.text}\n\nund fragt dich:\n${e.text}` });
    this.leitungNeu();
    void this.weiter();
  }

  // ---- Läufe starten
  /** Warum eine Aufgabe noch nicht beginnen darf. Leer = sie darf. */
  private hindernis(x: Auftrag, a: Agent): string {
    const vor = x.nach.map(id => this.s.auftrag(id)).find(v => v && v.status !== 'fertig');
    if (vor) return `Wartet auf „${kuerze(vor.titel, 80)}“`;
    if (this.s.laufende().some(l => l.agent_id === a.id)) return `${a.vorname} macht vorher noch etwas anderes fertig`;
    const gemeinsam = (d: string[]) => x.dateien.find(p => d.includes(p));
    for (const l of this.s.laufende()) {
      const p = l.art === 'arbeit' && gemeinsam(l.dateien);
      if (p) return `Wartet auf ${p}, dort arbeitet ${voll(this.s.agent(l.agent_id!)!)}`;
    }
    // Fertige, aber noch nicht freigegebene Änderungen an derselben Datei würden sich sonst widersprechen.
    for (const g of [...this.s.freigaben(), ...this.s.aktive().filter(g => g.id < x.gruppe!)]) {
      if (g.id === x.gruppe) continue;
      const p = gemeinsam([g, ...this.s.kinder(g.id, 'arbeit')].flatMap(k => (k.ergebnis ? (JSON.parse(k.ergebnis) as Ergebnis).dateien.map(d => d.pfad) : [])));
      if (p) return `Wartet auf ${p}: Dazu gibt es noch offene Änderungen aus Auftrag #${g.id}`;
    }
    return '';
  }
  /** Aufträge des Partners beginnen erst, wenn der Inhaber sie bestätigt hat. */
  private unbestaetigt(x: Auftrag) { const g = this.s.auftrag(x.gruppe); return g?.art === 'auftrag' && !g.bestaetigt && g.von !== this.inhaber(); }
  private async weiter() {
    if (this.startet) { this.nochmal = true; return; }
    if (!this.verbunden || this.hinweis() || this.s.wert('notaus', '0') === '1') return;
    this.startet = true;
    let geaendert = false;
    try {
      do {
        this.nochmal = false;
        const team = this.s.agents().some(a => !a.leitung);
        for (const g of this.s.aktive()) if (team && !this.s.kinder(g.id).length) { this.beginne(g); geaendert = true; }
        for (const x of this.s.wartende()) {
          if (this.s.auftrag(x.id)?.status !== 'offen') continue; // inzwischen zurückgezogen
          const lauf = this.s.laufende();
          const gleiche = lauf.filter(l => PLATZ[l.art] === PLATZ[x.art]).length;
          const a = (x.agent_id != null && this.s.agent(x.agent_id)) || (x.art === 'arbeit' ? passend(this.s, x.titel) : null);
          if (!a) continue;
          const warum = this.unbestaetigt(x) ? `Wartet auf die Bestätigung von ${this.inhaber()}` : gleiche >= PLAETZE[PLATZ[x.art]] ? 'Wartet auf einen freien Platz' : x.art === 'arbeit' ? this.hindernis(x, a) : !a.leitung && lauf.some(l => l.agent_id === a.id) ? 'Wartet' : '';
          if (warum !== x.warum) { this.s.auftragAendern(x.id, { warum }); geaendert = true; }
          if (!warum) { await this.starte(x, a); geaendert = true; }
          if (this.s.wert('notaus', '0') === '1') return;
        }
      } while (this.nochmal);
    } finally {
      this.startet = false;
      if (geaendert) this.aus.auftraege();
    }
  }
  private async starte(x: Auftrag, a: Agent) {
    const nr = x.gruppe ?? x.id;
    // Erst eintragen, dann starten: Die ersten Meldungen kommen sofort.
    this.s.auftragStatus(x.id, 'laeuft', a.id);
    this.gemeldet.set(x.id, 0);
    if (x.art === 'arbeit') this.s.agentAendern(a.id, { status: 'arbeitet', auftrag_id: x.id, schritt_nr: 0, schritte: SCHRITTE, datei: '', diff: [], hinweis: '' });
    else if (!a.leitung) this.s.agentAendern(a.id, { status: 'arbeitet', hinweis: 'Beantwortet eine Nachricht' });
    let r: { code: number; d: any };
    try {
      r = await this.ruf('POST', '/auftrag', {
        id: x.id, gruppe: nr, art: x.art, von: x.von, titel: x.titel, text: kuerze(this.auftragstext(x, a), 19_000), dateien: x.dateien,
        bisher: x.art === 'arbeit' || x.art === 'pruefung' ? '' : this.bisher(), agent: { name: voll(a), rolle: a.rolle, leitung: !!a.leitung },
        chefs: this.s.konten().map(k => `${k.name} (${k.rolle === 'inhaber' ? 'Inhaber' : 'Partner'})`).join(' und '),
      });
    } catch { r = { code: 0, d: {} }; }
    if (r.code !== 202) {
      if (this.s.auftrag(x.id)?.status === 'laeuft') {
        this.s.auftragStatus(x.id, 'offen', x.agent_id);
        this.s.auftragAendern(x.id, { warum: r.d.datei ? `Wartet auf ${r.d.datei}, dort arbeitet ${r.d.von}` : 'Wartet auf einen freien Platz' });
        if (x.art === 'arbeit') this.s.agentAendern(a.id, { status: 'wartet', auftrag_id: null, schritte: [], hinweis: '' }); else if (!a.leitung) this.ruhe(a);
      }
    } else this.notiz(a, 'start', x.art === 'gespraech' ? `Beantwortet eine Nachricht von ${x.von}` : x.art === 'plan' ? `Plant Auftrag #${nr}` : x.art === 'pruefung' ? `Prüft Auftrag #${nr}` : `Auftrag #${nr} von ${x.von} begonnen`);
    if (!a.leitung) this.aus.agent(a.id);
    this.leitungNeu();
  }
  /** Was der Agent zu lesen bekommt. Teamliste und Aufgaben sind immer der Stand von jetzt. */
  private auftragstext(x: Auftrag, a: Agent): string {
    const g = this.s.auftrag(x.gruppe);
    if (x.art === 'plan') return `${g!.titel}\n\n${this.lage()}`;
    if (x.art === 'pruefung') return `${g!.titel}\n\nDas hat dein Team dazu gemacht:\n${this.s.kinder(g!.id, 'arbeit').map(k => `Aufgabe ${k.id}, ${k.agent_id != null && this.s.agent(k.agent_id) ? voll(this.s.agent(k.agent_id)!) : 'nicht mehr im Team'}: ${k.titel}\nBericht: ${kuerze(k.bericht, 1500)}`).join('\n\n')}`;
    if (a.leitung && x.art === 'gespraech') return `${x.text}\n\n(Zur Einordnung, Stand jetzt)\n${this.lage()}`;
    return x.text;
  }
  private lage(): string {
    const team = this.s.agents().filter(a => !a.leitung).map(a => {
      const l = this.s.laufende().find(x => x.agent_id === a.id && x.art === 'arbeit'), n = this.s.offene(a.id).length;
      return `- Person ${a.id}: ${voll(a)}, ${a.rolle}, ${l ? `arbeitet an „${l.titel}“${l.dateien.length ? ` (${l.dateien.join(', ')})` : ''}` : 'frei'}${n ? `, ${n} weitere Aufgaben warten` : ''}`;
    });
    const offen = this.s.freigaben().map(f => `- #${f.id} ${kuerze(f.titel, 100)}: ${(JSON.parse(f.ergebnis) as Ergebnis).dateien.map(d => d.pfad).slice(0, 10).join(', ')}`);
    return `Dein Team:\n${team.join('\n')}${offen.length ? `\n\nFertig, aber noch nicht freigegeben (diese Änderungen fehlen in deiner Kopie):\n${offen.join('\n')}` : ''}`;
  }
  private bisher() {
    return this.s.nachrichten(14).map(n => `${n.von_name}${n.an_name ? ` an ${n.an_name}` : ''}: ${kuerze(n.text, 500)}`).join('\n');
  }

  // ---- Wünsche der beiden Chefs
  /** Was ein Agent gerade als Subagent in Claude tut. Setzt das Portal. */
  einsatzVon: (id: number) => string = () => '';
  vonMensch(k: Konto, an: Agent, text: string, alsAuftrag: boolean) {
    const g = alsAuftrag ? this.s.auftragNeu(text, k.name, an.leitung ? null : an.id) : null;
    const verlauf = this.s.nachrichtNeu({ von_typ: 'konto', von_id: k.id, von_name: k.name, an_id: an.id, an_name: voll(an), text, auftrag_id: g?.id ?? null });
    this.aus.nachricht(verlauf);
    const warum = this.s.wert('notaus', '0') === '1' ? 'Das Büro ist gerade angehalten, los geht es nach der Freigabe.' : this.hinweis();
    if (g) {
      const team = this.s.agents().some(a => !a.leitung);
      if (team) this.beginne(g);
      if (!team) this.sage(an, `Auftrag #${g.id} ist notiert. Sobald jemand im Team ist, geht es los.`, g.id);
      else if (an.leitung) this.sage(an, `Auftrag #${g.id} ist angekommen. ${warum || 'Ich sehe ihn mir an und verteile ihn dann.'}`, g.id);
      else if (warum || this.s.laufende().some(x => x.agent_id === an.id)) this.sage(an, `Auftrag #${g.id} ist notiert. ${warum || 'Vorher mache ich noch meine aktuelle Aufgabe fertig.'}`, g.id);
      if (!an.leitung) this.aus.agent(an.id);
      this.aus.auftraege();
      void this.weiter();
      return;
    }
    // Was das Büro selbst weiß, beantwortet es sofort. Ohne KI bleibt nichts liegen, das nie beantwortet würde.
    const kurz = this.hinweis() ? plausch(this.s, an, text, { hinweis: warum, einsatz: this.einsatzVon(an.id), wer: k.name }) : null;
    if (kurz || !this.schluessel) { const t = setTimeout(() => this.sage(an, kurz ?? RATLOS), 500); t.unref(); return; }
    if (warum) this.sage(an, `Notiert, ich antworte später. ${warum}`);
    const alsGespraech = () => { this.s.auftragNeu(text, k.name, an.id, { art: 'gespraech' }); void this.weiter(); };
    const laufend = an.leitung ? undefined : this.s.laufende().find(x => x.agent_id === an.id);
    if (!laufend) return alsGespraech();
    this.ruf('POST', '/nachricht', { id: laufend.id, nr: verlauf.id, von: k.name, text }).then(r => { if (r.code !== 202) alsGespraech(); }, alsGespraech);
  }
  begruessen(a: Agent, k: Konto) {
    this.notiz(a, 'info', `Von ${k.name} eingestellt`);
    this.aus.agent(a.id);
    this.sage(this.s.leitung(), `Willkommen im Team, ${a.vorname}! Neue Verstärkung für ${a.rolle}.`);
    void this.weiter();
  }
  /** Der Agent wurde gerade entfernt; was er noch macht, wird beendet. */
  vergessen(_id: number, laufend: number[]) {
    // „neu“: Die Aufgabe geht an jemand anderen und beginnt von vorn.
    for (const id of laufend) void this.ruf('POST', '/abbruch', { id, neu: true }).catch(() => {});
    this.leitungNeu();
    this.aus.auftraege();
  }
  /** Bricht ab, was der Agent gerade macht. Gehört es zu einem Auftrag, endet der ganze Auftrag. */
  async abbrechen(agentId: number, k: Konto) {
    for (const x of this.s.laufende()) if (x.agent_id === agentId) {
      if (x.gruppe) await this.auftragAbbrechen(x.gruppe, k); else await this.ruf('POST', '/abbruch', { id: x.id });
    }
  }
  /** Bricht einen ganzen Auftrag ab, mit allen Aufgaben. */
  async auftragAbbrechen(id: number, k: Konto): Promise<string | null> {
    const g = this.s.auftrag(id);
    if (g?.art !== 'auftrag' || (g.status !== 'offen' && g.status !== 'laeuft')) return 'Dieser Auftrag läuft nicht mehr.';
    this.schluss(g, `${k.name} hat Auftrag #${g.id} abgebrochen. Davon wird nichts übernommen.`);
    this.aus.auftraege();
    void this.weiter();
    return null;
  }
  /** Der Inhaber macht einen Auftrag selbst, in seiner eigenen Claude-Sitzung. Das Team fängt ihn dann nicht an. */
  selbst(id: number, k: Konto, aktion: Selbst, bericht = ''): string | null {
    const g = this.s.auftrag(id);
    if (g?.art !== 'auftrag' || (g.status !== 'offen' && g.status !== 'laeuft')) return 'Dieser Auftrag ist schon abgeschlossen.';
    const kinder = this.s.kinder(id), meins = kinder.find(x => x.art === 'selbst' && x.status === 'laeuft');
    if (aktion === 'bestaetige') {
      if (g.bestaetigt) return null;
      this.s.auftragAendern(g.id, { bestaetigt: 1 });
      this.sage(this.s.leitung(), `${k.name} hat Auftrag #${g.id} bestätigt.${this.hinweis() ? '' : ' Das Team fängt an.'}`, g.id);
      this.aus.auftraege(); void this.weiter();
      return null;
    }
    if (aktion === 'nimm') {
      if (!g.bestaetigt) this.s.auftragAendern(g.id, { bestaetigt: 1 });
      if (meins) return null;
      if (kinder.some(begonnen)) return 'Das Team arbeitet schon an diesem Auftrag.';
      for (const x of kinder) { this.s.laufWeg(x.id); if (x.agent_id != null) this.aus.agent(x.agent_id); }
      this.s.auftragNeu(kuerze(g.titel, 140), g.von, null, { art: 'selbst', gruppe: g.id });
      this.s.auftragStatus(g.id, 'laeuft', null);
      this.s.auftragStatus(this.s.kinder(id, 'selbst').at(-1)!.id, 'laeuft', null);
      this.sage(this.s.leitung(), `${k.name} hat Auftrag #${g.id} ${g.von === k.name || g.bestaetigt ? 'übernommen' : 'bestätigt'}.`, g.id);
    } else if (!meins) return 'Dieser Auftrag ist gerade nicht bei dir.';
    else if (aktion === 'zurueck') {
      this.s.laufWeg(meins.id);
      if (this.s.agents().some(a => !a.leitung)) this.beginne(g);
      this.sage(this.s.leitung(), `${k.name} hat Auftrag #${g.id} an das Team zurückgegeben.`, g.id);
      void this.weiter();
    } else {
      this.s.auftragAendern(meins.id, { bericht });
      this.schluss(g, `${k.name} hat Auftrag #${g.id} erledigt${g.von === k.name ? '' : `, der Wunsch kam von ${g.von}`}.\n\n${bericht}`, 'fertig');
    }
    this.aus.auftraege();
    return null;
  }
  async notaus(aktiv: boolean) {
    const r = await this.ruf('POST', '/notaus', { aktiv });
    if (r.code !== 200) throw new Error('Die Werkstatt hat nicht geantwortet.');
    if (!aktiv) { const t = setTimeout(() => void this.weiter(), 300); t.unref(); }
  }
  async freigeben(auftrag: Auftrag, k: Konto, ja: boolean): Promise<string | null> {
    if (ja) {
      const r = await this.ruf('POST', '/uebernehmen', { id: auftrag.id, wer: k.name });
      if (r.code !== 200 || !r.d.ok) return `${r.d.grund ?? r.d.fehler ?? 'Das hat nicht geklappt.'} Lehne das Ergebnis ab und schicke den Auftrag neu, dann baut das Team auf dem aktuellen Stand auf.`;
    }
    this.s.auftragErgebnis(auftrag.id, { freigabe: ja ? 'uebernommen' : 'verworfen' });
    this.sage(this.s.leitung(), ja ? `${k.name} hat Auftrag #${auftrag.id} freigegeben. Die Änderungen sind im gemeinsamen Stand.` : `${k.name} hat das Ergebnis von Auftrag #${auftrag.id} nicht übernommen.`, auftrag.id);
    this.aus.auftraege();
    for (const x of this.s.kinder(auftrag.id, 'arbeit')) if (x.agent_id != null) this.aus.agent(x.agent_id);
    void this.weiter();
    return null;
  }

  private sage(von: Agent, text: string, auftrag: number | null = null, an: Agent | null = null) {
    this.aus.nachricht(this.s.nachrichtNeu({ von_typ: 'agent', von_id: von.id, von_name: voll(von), an_id: an?.id ?? null, an_name: an ? voll(an) : '', text, auftrag_id: auftrag }));
  }
  private notiz(a: Agent, art: string, text: string) { this.aus.verlauf(this.s.verlaufNeu(a.id, art, text)); }
  private leitungNeu() {
    const l = this.s.leitung(), alle = this.s.laufende(), selbst = alle.filter(x => x.agent_id === l.id).at(-1), n = alle.filter(x => x.art === 'arbeit').length;
    const hinweis = selbst?.art === 'plan' ? `Plant Auftrag #${selbst.gruppe}` : selbst?.art === 'pruefung' ? `Prüft Auftrag #${selbst.gruppe}`
      : selbst ? (selbst.antwort ? `Hilft ${selbst.von}` : `Antwortet ${selbst.von}`) : n ? `Betreut ${n === 1 ? 'eine laufende Aufgabe' : `${n} laufende Aufgaben`}` : 'Bereit für Aufträge';
    this.s.agentAendern(l.id, { status: alle.length ? 'arbeitet' : 'wartet', hinweis });
    this.aus.agent(l.id);
  }
}

/** Der Teamleiter und ein Team, wie es im Auftrag steht. Entfernen und Einstellen geht jederzeit im Büro. */
const TEAM = ['Entwicklung', 'Frontend', 'Grafik', 'Testing'];
function stelleEin(s: Speicher, rolle: string, leitung = false) {
  const n = zufallsName(undefined, new Set(s.agents().map(voll)));
  return s.agentNeu({ ...n, rolle, leitung, aussehen: zufallsAussehen(n.herkunft, Math.random, n.vorname) });
}
export function ersteBesetzung(s: Speicher) {
  const l = stelleEin(s, 'Teamleiter', true);
  for (const r of TEAM) stelleEin(s, r);
  s.wertSetzen('stufe', '3');
  s.agentAendern(l.id, { hinweis: 'Bereit für Aufträge' });
  s.nachrichtNeu({ von_typ: 'agent', von_id: l.id, von_name: voll(l), an_id: null, an_name: '', auftrag_id: null, text: 'Willkommen! Schickt mir einen Auftrag, ich verteile ihn im Team, prüfe das Ergebnis und berichte euch. Übernommen wird nur, was der Inhaber freigibt.' });
}
/** Ein Büro aus Stufe 2 bekommt einmalig die fehlenden Rollen dazu. */
export function verstaerke(s: Speicher) {
  if (s.wert('stufe', '2') !== '2') return;
  s.wertSetzen('stufe', '3');
  const da = new Set(s.agents().map(a => a.rolle)), neu = TEAM.filter(r => !da.has(r)).map(r => stelleEin(s, r)), l = s.leitung();
  if (neu.length) s.nachrichtNeu({ von_typ: 'agent', von_id: l.id, von_name: voll(l), an_id: null, an_name: '', auftrag_id: null, text: `Neu im Team: ${neu.map(a => `${voll(a)} (${a.rolle})`).join(', ')}. Ab jetzt verteile ich eure Aufträge, prüfe die Ergebnisse und beantworte auch Fragen.` });
}
