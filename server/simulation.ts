// Testbetrieb der Stufe 1: spielt Arbeit vor, ohne KI und ohne echte Dateien anzufassen.
// Im echten Betrieb übernimmt echt.ts; die Schnittstelle zum Büro ist dieselbe.
import { zufallsAussehen, zufallsName, type Zufall } from './aussehen.ts';
import { kalendertag, type Agent, type Auftrag, type DiffZeile, type Konto, type Nachricht, type Speicher } from './speicher.ts';

interface Vorlage { titel: string; datei: string; schritte: string[]; diff: DiffZeile[] }

const S = (...mitte: string[]) => ['Auftrag lesen', 'Code ansehen', ...mitte, 'Ergebnis prüfen', 'Bericht schreiben'];
const AUFGABEN: Record<string, Vorlage[]> = {
  Frontend: [
    { titel: 'Pausemenü auf kleinen Bildschirmen lesbar machen', datei: 'src/style.css', schritte: S('Abstände anpassen'), diff: [[' ', '.pause .menue {'], ['-', '  width: 520px;'], ['+', '  width: min(520px, 92vw);'], ['+', '  max-height: 88dvh;'], [' ', '}']] },
    { titel: 'Ladebalken im Vorspann ergänzen', datei: 'src/intro.js', schritte: S('Fortschritt anzeigen'), diff: [[' ', 'worker.onmessage = e => {'], ['+', "  if (e.data.type === 'load') balken.value = e.data.anteil;"], [' ', '  zeichne(e.data);'], [' ', '};']] },
  ],
  Backend: [
    { titel: 'Speicherstand mit Versionsnummer sichern', datei: 'src/main.js', schritte: S('Altes Format übernehmen', 'Speichern umbauen'), diff: [['-', 'const store = { km: 0 };'], ['+', 'const store = { version: 2, km: 0 };'], [' ', ''], ['+', 'if (alt.version !== 2) alt = uebernehmen(alt);'], [' ', 'Object.assign(store, alt);']] },
    { titel: 'Kartendaten schneller laden', datei: 'src/data.js', schritte: S('Ladezeit messen', 'Dateien parallel laden'), diff: [['-', "const stadt = await lade('city.dat');"], ['-', "const boden = await lade('ground.dat');"], ['+', 'const [stadt, boden] = await Promise.all(['], ['+', "  lade('city.dat'), lade('ground.dat'),"], ['+', ']);']] },
  ],
  Grafik: [
    { titel: 'Abendhimmel weicher verlaufen lassen', datei: 'src/sky.js', schritte: S('Farbverlauf abstimmen', 'Vorschau vergleichen'), diff: [[' ', 'const abend = new Color('], ['-', "  '#ff7a3c'"], ['+', "  '#f2925f'"], [' ', ');'], ['+', 'himmel.uniforms.weich.value = 0.35;']] },
    { titel: 'Lackspiegelung im Autohaus verbessern', datei: 'src/showroom.js', schritte: S('Licht setzen'), diff: [['-', 'lack.roughness = 0.4;'], ['+', 'lack.roughness = 0.22;'], ['+', 'lack.clearcoat = 1;']] },
  ],
  Testing: [
    { titel: 'Probefahrt über die Rheinkniebrücke testen', datei: 'src/test.js', schritte: S('Strecke abfahren', 'Bildrate messen'), diff: [['+', "pruefe('Brücke ohne Ruckler', async () => {"], ['+', "  const fps = await fahre('rheinkniebruecke');"], ['+', '  erwarte(fps).mindestens(50);'], ['+', '});']] },
    { titel: 'Kollision an Bordsteinen nachstellen', datei: 'src/physics.js', schritte: S('Fehler nachstellen', 'Messwerte sammeln'), diff: [[' ', 'if (hoehe > 0.12) {'], ['-', '  auto.v = 0;'], ['+', '  auto.v *= 0.6;'], [' ', '}']] },
  ],
  Leveldesign: [
    { titel: 'Bäume an der Königsallee verteilen', datei: 'src/world.js', schritte: S('Positionen setzen', 'Abstände prüfen'), diff: [['+', 'for (const p of koe.baumreihe(9)) {'], ['+', "  pflanze('kastanie', p, 0.8 + zufall() * 0.4);"], ['+', '}']] },
    { titel: 'Beschilderung am Hafen ergänzen', datei: 'src/exterior.js', schritte: S('Schilder platzieren'), diff: [[' ', 'schilder.push('], ['+', "  schild('Medienhafen', 512, -208),"], ['+', "  schild('Zollhof', 540, -231),"], [' ', ');']] },
  ],
  Sound: [
    { titel: 'Motorgeräusch bei niedriger Drehzahl glätten', datei: 'src/audio.js', schritte: S('Klang anhören', 'Filter einstellen'), diff: [['-', 'filter.frequency.value = 900;'], ['+', 'filter.frequency.setTargetAtTime(600 + rpm * 0.4, t, 0.08);']] },
  ],
};
const ALLGEMEIN: Vorlage = { titel: 'Hinweise im Projekt zusammentragen', datei: 'docs/notizen.md', schritte: S('Notizen schreiben'), diff: [['+', '## Offene Punkte'], ['+', '- Steuerung am Tablet prüfen']] };

export const ROLLEN = [...Object.keys(AUFGABEN), 'Dokumentation', 'Entwicklung'];

const STICHWORTE: [string, RegExp][] = [
  ['Sound', /sound|ton\b|musik|geräusch|audio|hupe/i],
  ['Testing', /test|fehler|bug|prüf|absturz|ruckel/i],
  ['Grafik', /grafik|farbe|licht|textur|modell|himmel|schatten|optik/i],
  ['Backend', /speicher|daten|server|laden|konto|login/i],
  ['Leveldesign', /karte|straße|strasse|baum|bäume|gebäude|stadt|strecke|schild/i],
  ['Frontend', /menü|menu|button|knopf|anzeige|hud|schrift|oberfläche|layout/i],
];
const FEHLERTEXTE = ['Der Probelauf ist fehlgeschlagen', 'Ein erwarteter Wert fehlt', 'Die Prüfung meldet eine Abweichung'];

export interface Ausgang {
  agent(id: number): void; nachricht(n: Nachricht): void; verlauf(v: object): void; kosten(): void;
  notaus(aktiv: boolean): void; betrieb(): void; auftraege(): void;
}
export type Selbst = 'bestaetige' | 'nimm' | 'zurueck' | 'fertig';
/** Was das Portal vom Betrieb braucht, egal ob Testbetrieb oder echte Agents. */
export interface Betrieb {
  readonly test: boolean;
  takt(jetzt: number): void; begruessen(a: Agent, k: Konto): void; vergessen(id: number, laufend: number[]): void;
  vonMensch(k: Konto, an: Agent, text: string, alsAuftrag: boolean): void;
  hinweis(): string; beenden(): void; notaus(aktiv: boolean): Promise<void>; abbrechen(agentId: number, k: Konto): Promise<void>;
  auftragAbbrechen(id: number, k: Konto): Promise<string | null>;
  freigeben(auftrag: Auftrag, k: Konto, ja: boolean): Promise<string | null>;
  /** Der Inhaber übernimmt einen Auftrag selbst. Rückgabe: warum es nicht geht. */
  selbst(id: number, k: Konto, aktion: Selbst, bericht?: string): string | null;
}

/** Sucht nach Stichworten im Auftrag die passende Rolle und darin die Person mit der wenigsten Arbeit. */
export function passend(s: Speicher, text: string): Agent | null {
  const rolle = STICHWORTE.find(([, r]) => r.test(text))?.[0];
  const punkte = (a: Agent) => (a.rolle === rolle ? 4 : 0) + (a.status === 'wartet' || a.status === 'fertig' ? 2 : 0) - s.offene(a.id).length * 3;
  return s.agents().filter(a => !a.leitung).sort((a, b) => punkte(b) - punkte(a) || a.id - b.id)[0] ?? null;
}

export const voll = (a: Agent) => `${a.vorname} ${a.nachname}`;

export class Simulation implements Betrieb {
  readonly test = true;
  private s: Speicher; private aus: Ausgang; private z: Zufall;
  private faellig = new Map<number, number>();
  private erledigt = 0;

  constructor(s: Speicher, aus: Ausgang, z: Zufall = Math.random) { this.s = s; this.aus = aus; this.z = z; }

  private wahl<T>(l: T[]): T { return l[Math.floor(this.z() * l.length)]; }
  private in(id: number, jetzt: number, von: number, bis: number) { this.faellig.set(id, jetzt + (von + this.z() * (bis - von)) * 1000); }
  private sage(von: Agent, text: string, an?: { id: number; name: string } | null, auftrag: number | null = null) {
    this.aus.nachricht(this.s.nachrichtNeu({
      von_typ: 'agent', von_id: von.id, von_name: voll(von), an_id: an?.id ?? null, an_name: an?.name ?? '', text, auftrag_id: auftrag,
    }));
  }
  private notiz(a: Agent, art: string, text: string) { this.aus.verlauf(this.s.verlaufNeu(a.id, art, text)); }
  vergessen(id: number) { this.faellig.delete(id); this.leitungNeu(); }
  hinweis() { return ''; }
  beenden() {}
  async notaus() {}
  async abbrechen() {}
  async auftragAbbrechen() { return 'Im Testbetrieb gibt es nichts abzubrechen.'; }
  async freigeben() { return 'Im Testbetrieb gibt es nichts zu übernehmen.'; }
  selbst() { return 'Im Testbetrieb erledigt das Beispielteam alle Aufträge.'; }

  begruessen(a: Agent, k: Konto) {
    this.notiz(a, 'info', `Von ${k.name} eingestellt`);
    this.aus.agent(a.id);
    this.sage(this.s.leitung(), `Willkommen im Team, ${a.vorname}! Neue Verstärkung für ${a.rolle}.`);
    this.in(a.id, Date.now(), 4, 8);
  }

  /** Nachricht oder Auftrag eines der beiden Chefs. */
  vonMensch(k: Konto, an: Agent, text: string, alsAuftrag: boolean) {
    const leitung = this.s.leitung();
    const ziel = alsAuftrag && an.leitung ? passend(this.s, text) : an;
    const auftrag = alsAuftrag ? this.s.auftragNeu(text, k.name, ziel && !ziel.leitung ? ziel.id : null) : null;
    this.aus.nachricht(this.s.nachrichtNeu({
      von_typ: 'konto', von_id: k.id, von_name: k.name, an_id: an.id, an_name: voll(an), text, auftrag_id: auftrag?.id ?? null,
    }));
    if (!auftrag) {
      this.sage(an, `Testantwort: Nachricht angekommen, ${k.name}. Echte Antworten gibt es nur im echten Betrieb.`);
      return;
    }
    if (!ziel) { this.sage(leitung, `Auftrag #${auftrag.id} ist notiert. Sobald jemand im Team ist, geht es los.`, null, auftrag.id); return; }
    const frei = ziel.status === 'wartet' || ziel.status === 'fertig';
    const stopp = this.s.wert('notaus', '0') === '1' ? ' Das Büro ist gerade angehalten, los geht es erst nach der Freigabe.' : '';
    this.sage(an, an.leitung
      ? `Auftrag #${auftrag.id} von ${k.name} geht an ${voll(ziel)} (${ziel.rolle}).${stopp || (frei ? '' : ' Dort läuft noch etwas, er steht als Nächstes an.')}`
      : `Auftrag #${auftrag.id} übernehme ich.${stopp || (frei ? '' : ' Vorher bringe ich noch meine aktuelle Aufgabe zu Ende.')}`, null, auftrag.id);
    if (frei) this.in(ziel.id, Date.now(), 1, 2);
    this.aus.agent(ziel.id);
  }

  takt(jetzt: number) {
    if (this.s.wert('notaus', '0') === '1') return;
    for (const a of this.s.agents()) {
      if (a.leitung) continue;
      if (!this.faellig.has(a.id)) { this.in(a.id, jetzt, 2, 12); continue; }
      if (jetzt >= this.faellig.get(a.id)!) this.weiter(a, jetzt);
    }
  }

  private weiter(a: Agent, jetzt: number) {
    if (a.status === 'arbeitet') this.arbeiten(a, jetzt);
    else if (a.status === 'fehler') this.helfen(a, jetzt);
    else if (a.status === 'fertig' && !this.s.naechsterAuftrag(a.id)) {
      this.s.agentAendern(a.id, { status: 'wartet', auftrag_id: null, schritt_nr: 0, schritte: [], datei: '', diff: [], hinweis: '' });
      this.in(a.id, jetzt, 8, 26);
    } else this.beginnen(a, jetzt);
    this.aus.agent(a.id);
    this.leitungNeu();
  }

  /** Eine Datei darf immer nur von einem Agent bearbeitet werden. */
  bearbeiter(datei: string, ausser: number): Agent | undefined {
    return this.s.agents().find(x => x.id !== ausser && x.datei === datei && (x.status === 'arbeitet' || x.status === 'fehler'));
  }

  private beginnen(a: Agent, jetzt: number) {
    const offen = this.s.naechsterAuftrag(a.id);
    const vorlagen = AUFGABEN[a.rolle] ?? [ALLGEMEIN];
    const v = vorlagen.find(x => !this.bearbeiter(x.datei, a.id) && (offen || this.z() < 0.6)) ?? this.wahl(vorlagen);
    const belegt = this.bearbeiter(v.datei, a.id);
    if (belegt) {
      this.s.agentAendern(a.id, { status: 'wartet', auftrag_id: null, schritt_nr: 0, schritte: [], datei: '', diff: [], hinweis: `Wartet auf ${v.datei}, dort arbeitet ${voll(belegt)}` });
      this.in(a.id, jetzt, 8, 16);
      return;
    }
    const auftrag = offen ?? this.s.auftragNeu(v.titel, voll(this.s.leitung()), a.id);
    this.s.auftragStatus(auftrag.id, 'laeuft', a.id);
    this.s.agentAendern(a.id, { status: 'arbeitet', auftrag_id: auftrag.id, schritt_nr: 0, schritte: v.schritte, datei: v.datei, diff: v.diff, hinweis: '' });
    this.notiz(a, 'start', `Auftrag #${auftrag.id} begonnen: ${auftrag.titel}`);
    this.in(a.id, jetzt, 7, 15);
  }

  private arbeiten(a: Agent, jetzt: number) {
    // Beispielwert: beginnt vor dem Limit von vorn. Die echte Sperre kommt mit dem Vermittlungsdienst.
    const dazu = 0.004 + this.z() * 0.02, kosten = Number(this.s.wert('kosten', '0')) + dazu;
    this.s.wertSetzen('kosten', (kosten < Number(this.s.wert('limit', '20')) ? kosten : 3.42).toFixed(4));
    this.s.buche({ lauf: a.auftrag_id, gruppe: a.auftrag_id, agent: a.id, von: this.s.auftrag(a.auftrag_id)?.von ?? '', betrag: dazu });
    this.aus.kosten();
    if (a.schritt_nr >= 1 && a.schritt_nr < a.schritte.length - 1 && this.z() < 0.05) {
      const grund = this.wahl(FEHLERTEXTE);
      this.s.agentAendern(a.id, { status: 'fehler', hinweis: grund });
      this.notiz(a, 'fehler', grund);
      this.sage(a, `Ich hänge bei „${a.schritte[a.schritt_nr]}“: ${grund}.`, { id: this.s.leitung().id, name: voll(this.s.leitung()) }, a.auftrag_id);
      this.in(a.id, jetzt, 12, 20);
      return;
    }
    if (a.schritt_nr < a.schritte.length - 1) {
      this.s.agentAendern(a.id, { schritt_nr: a.schritt_nr + 1 });
      this.notiz(a, 'schritt', a.schritte[a.schritt_nr + 1]);
      this.in(a.id, jetzt, 7, 15);
      return;
    }
    const auftrag = this.s.auftrag(a.auftrag_id);
    if (auftrag) this.s.auftragStatus(auftrag.id, 'fertig', a.id);
    this.s.agentAendern(a.id, { status: 'fertig', hinweis: '' });
    this.notiz(a, 'fertig', `Auftrag #${a.auftrag_id} abgeschlossen`);
    this.sage(a, `Fertig: ${auftrag?.titel ?? 'Aufgabe'}. Geändert wurde ${a.datei}.`, null, a.auftrag_id);
    if (++this.erledigt % 4 === 0) this.sage(this.s.leitung(), 'Kurzer Stand: vier weitere Aufgaben sind geprüft und abgeschlossen.');
    this.in(a.id, jetzt, 14, 26);
  }

  private helfen(a: Agent, jetzt: number) {
    this.s.agentAendern(a.id, { status: 'arbeitet', hinweis: '' });
    this.notiz(a, 'hilfe', 'Teamleiter hat geholfen, es geht weiter');
    this.sage(this.s.leitung(), 'Ich habe mir das angesehen. Setz beim letzten Schritt neu an, dann passt es.', { id: a.id, name: voll(a) }, a.auftrag_id);
    this.in(a.id, jetzt, 7, 14);
  }

  private leitungNeu() {
    const l = this.s.leitung(), team = this.s.agents().filter(a => !a.leitung);
    const aktiv = team.filter(a => a.status === 'arbeitet').length, fehler = team.filter(a => a.status === 'fehler').length;
    const status = aktiv || fehler ? 'arbeitet' : 'wartet';
    const hinweis = fehler ? `Hilft bei ${fehler === 1 ? 'einem Problem' : `${fehler} Problemen`}` : aktiv ? `Betreut ${aktiv} laufende ${aktiv === 1 ? 'Aufgabe' : 'Aufgaben'}` : 'Wartet auf Aufträge';
    if (l.status !== status || l.hinweis !== hinweis) {
      this.s.agentAendern(l.id, { status, hinweis });
      this.aus.agent(l.id);
    }
  }
}

/** Erstbefüllung, bei der alle vier Zustände sofort zu sehen sind. */
export function testdaten(s: Speicher, z: Zufall = Math.random) {
  const vergeben = new Set<string>();
  const neu = (rolle: string, herkunft: string, leitung = false) => {
    const n = zufallsName(herkunft, vergeben, z);
    vergeben.add(`${n.vorname} ${n.nachname}`);
    return s.agentNeu({ ...n, rolle, leitung, aussehen: zufallsAussehen(n.herkunft, z, n.vorname) });
  };
  const l = neu('Teamleiter', 'griechisch', true);
  const team = ([['Frontend', 'tuerkisch'], ['Backend', 'nigerianisch'], ['Grafik', 'japanisch'], ['Testing', 'polnisch'],
    ['Leveldesign', 'brasilianisch'], ['Sound', 'schwedisch'], ['Frontend', 'indisch'], ['Testing', 'persisch']] as const)
    .map(([r, h]) => neu(r, h));
  const beginne = (a: Agent, nr: number, i: number) => {
    const v = AUFGABEN[a.rolle][i], auftrag = s.auftragNeu(v.titel, voll(l), a.id);
    s.auftragStatus(auftrag.id, 'laeuft', a.id);
    s.verlaufNeu(a.id, 'start', `Auftrag #${auftrag.id} begonnen: ${v.titel}`);
    return s.agentAendern(a.id, { status: 'arbeitet', auftrag_id: auftrag.id, schritt_nr: nr, schritte: v.schritte, datei: v.datei, diff: v.diff });
  };
  beginne(team[0], 2, 0); beginne(team[1], 3, 0); beginne(team[2], 1, 0); beginne(team[4], 2, 0);
  const f = beginne(team[3], 4, 0);
  s.agentAendern(f.id, { status: 'fertig' });
  s.auftragStatus(f.auftrag_id!, 'fertig', f.id);
  s.agentAendern(beginne(team[7], 2, 1).id, { status: 'fehler', hinweis: FEHLERTEXTE[0] });
  s.agentAendern(l.id, { status: 'arbeitet', hinweis: 'Hilft bei einem Problem' });
  // Beispielkosten für die Anzeige: vier Wochen, in diesem Monat zusammen 3,42 $.
  const namen = s.konten().map(k => k.name), heute = Date.now(), reihe = Array.from({ length: 28 }, (_, i) => ({ zeit: heute - i * 86400_000, betrag: z() < 0.25 ? 0 : 0.05 + z() * 0.3 }));
  const monat = kalendertag(heute).slice(0, 7), dieser = reihe.filter(x => kalendertag(x.zeit).startsWith(monat)), summe = dieser.reduce((n, x) => n + x.betrag, 0) || 1;
  for (const x of dieser) x.betrag *= 3.42 / summe;
  reihe.forEach((x, i) => { const a = team[i % team.length]; if (x.betrag) s.buche({ ...x, lauf: a.auftrag_id, gruppe: s.agent(a.id)!.auftrag_id, agent: a.id, von: namen[i % 3 ? 0 : 1] ?? voll(l) }); });
  s.wertSetzen('kosten', '3.42');
  s.wertSetzen('limit', '20');
  s.nachrichtNeu({ von_typ: 'agent', von_id: l.id, von_name: voll(l), an_id: null, an_name: '', auftrag_id: null, text: 'Guten Morgen! Das Team ist eingerichtet. Das hier ist der Testbetrieb: Alle Aufgaben, Änderungen und Kosten sind Beispiele.' });
}
