// Mit dem Team sprechen: Das Mikrofon macht aus Worten Text, die Agents lesen ihre Antworten mit eigener Stimme vor.
const Erkennung = window.SpeechRecognition ?? window.webkitSpeechRecognition, stimmen = () => (window.speechSynthesis?.getVoices() ?? []).filter(v => v.lang.toLowerCase().startsWith('de'));
export class Sprache {
  constructor({ ton, melde }) { this.ton = ton; this.melde = melde; this.vorlesen = false; try { this.vorlesen = localStorage.getItem('buero-stimme') === '1'; } catch { /* aus */ } window.speechSynthesis?.getVoices(); }
  get hoerbar() { return !!Erkennung; }
  get sprechbar() { return !!window.speechSynthesis; }
  schalte(an = !this.vorlesen) { this.vorlesen = an; try { localStorage.setItem('buero-stimme', an ? '1' : '0'); } catch { /* egal */ } if (!an) window.speechSynthesis?.cancel(); return an; }
  /** Hört einmal zu. teil bekommt laufend den Zwischenstand, die Zusage den fertigen Satz (leer, wenn nichts ankam). */
  hoere(teil) {
    if (!Erkennung) return Promise.reject(new Error('Dieser Browser kann keine Sprache erkennen. Nimm Chrome oder Edge.'));
    window.speechSynthesis?.cancel(); this.stopp(); const r = this.r = new Erkennung(); r.lang = 'de-DE'; r.interimResults = true; r.maxAlternatives = 1; this.ton?.leiser(true);
    return new Promise((ja, nein) => {
      let text = '', grund = '';
      r.onresult = e => { text = [...e.results].map(x => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); teil(text); };
      r.onerror = e => { grund = { 'not-allowed': 'Das Mikrofon ist nicht freigegeben. Klick auf das Schloss neben der Adresse und erlaube es.', 'service-not-allowed': 'Die Spracherkennung ist in diesem Browser abgeschaltet.', 'audio-capture': 'Es wurde kein Mikrofon gefunden.', network: 'Die Spracherkennung ist gerade nicht erreichbar.' }[e.error] ?? ''; };
      r.onend = () => { if (this.r === r) this.r = null; this.ton?.leiser(!!this.fernsehen); if (grund) nein(new Error(grund)); else ja(text); };
      try { r.start(); } catch (e) { nein(e); }
    });
  }
  stopp() { this.r?.stop(); }
  /** Liest vor. Jede Nummer bekommt ihre eigene, immer gleiche Stimme. */
  sprich(nummer, text) {
    const s = window.speechSynthesis; if (!s || !this.vorlesen || !text) return;
    const u = new SpeechSynthesisUtterance(text.replace(/#(\d+)/g, 'Nummer $1').replace(/[„“`*_]/g, '').slice(0, 400)), l = stimmen(); u.lang = 'de-DE'; if (l.length) u.voice = l[nummer % l.length]; u.pitch = 0.75 + (nummer * 37 % 60) / 100; u.rate = 0.98 + (nummer * 13 % 14) / 100;
    u.onstart = () => this.ton?.leiser(true); u.onend = u.onerror = () => { if (!s.pending) this.ton?.leiser(!!this.fernsehen); }; if (s.pending) s.cancel(); s.speak(u);
  }
}
