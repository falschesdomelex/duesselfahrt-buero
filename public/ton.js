// Töne und Musik fürs Büro. Alles wird im Browser erzeugt, es gibt keine Tondateien.
const lies = (k, sonst) => { try { return localStorage.getItem(k) ?? sonst; } catch { return sonst; } }, merke = (k, w) => { try { localStorage.setItem(k, w); } catch { /* gilt dann bis zum Neuladen */ } };
const hz = n => 440 * 2 ** ((n - 69) / 12);
/** Ruhige Akkorde, je vier Töne und ein Bass. */
const AKKORDE = [[41, 57, 60, 64, 67], [40, 55, 59, 62, 67], [38, 57, 60, 65, 69], [43, 57, 59, 65, 69], [41, 55, 60, 64, 69], [45, 55, 60, 64, 71], [38, 53, 60, 64, 69], [36, 55, 59, 64, 67]];

export class Ton {
  constructor() { this.musikAn = lies('buero-musik', '1') === '1'; this.toeneAn = lies('buero-toene', '1') === '1'; for (const art of ['pointerdown', 'keydown']) addEventListener(art, () => this.wecke(), { once: false, passive: true }); }
  /** Browser erlauben Ton erst nach dem ersten Klick oder Tastendruck. */
  wecke() {
    if (this.k) { if (this.k.state === 'suspended' && !document.hidden) this.k.resume(); return; }
    const K = window.AudioContext; if (!K || !(this.musikAn || this.toeneAn)) return;
    const k = this.k = new K({ latencyHint: 'interactive' }), g = (w, ziel) => { const x = k.createGain(); x.gain.value = w; x.connect(ziel); return x; };
    this.aus = k.createDynamicsCompressor(); this.aus.threshold.value = -16; this.aus.connect(k.destination);
    this.toene = g(this.toeneAn ? 0.5 : 0, this.aus); this.musik = g(0, this.aus);
    const n = k.createBuffer(1, k.sampleRate * 2, k.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.rausch = n;
    // Kleiner Raumhall
    const hall = k.createConvolver(), l = k.createBuffer(2, k.sampleRate * 1.8, k.sampleRate); for (let c = 0; c < 2; c++) { const x = l.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 3.2; }
    hall.buffer = l; this.hall = g(0.32, hall); hall.connect(this.musik);
    this.band = k.createBiquadFilter(); this.band.type = 'lowpass'; this.band.frequency.value = 1500; this.band.connect(this.musik); this.band.connect(this.hall);
    // Dauergeräusche: Rollen, Klimaanlage, Plattenknistern
    const dauer = (typ, f, q, ziel) => { const s = k.createBufferSource(), b = k.createBiquadFilter(), v = g(0, ziel); s.buffer = n; s.loop = true; b.type = typ; b.frequency.value = f; b.Q.value = q; s.connect(b).connect(v); s.start(0, Math.random()); return { v, b, s }; };
    this.roll = dauer('bandpass', 420, 0.7, this.toene); this.luft = dauer('lowpass', 260, 0.4, this.toene); this.knister = dauer('highpass', 5200, 0.3, this.musik); this.knister.v.gain.value = 0.006;
    if (this.klimaAn) this.klima(true);
    this.zeit = k.currentTime + 0.3; this.schlag = 0; this.takt = setInterval(() => this.spieleMusik(), 260); this.regle();
    document.addEventListener('visibilitychange', () => { if (document.hidden) k.suspend(); else k.resume(); });
  }
  regle() { if (!this.k) return; const t = this.k.currentTime; this.musik.gain.setTargetAtTime(this.musikAn && !this.leise ? 0.2 : 0, t, 0.6); this.toene.gain.setTargetAtTime(this.toeneAn ? 0.5 : 0, t, 0.05); }
  schalteMusik(an = !this.musikAn) { this.musikAn = an; merke('buero-musik', an ? '1' : '0'); this.wecke(); this.regle(); return an; }
  schalteToene(an = !this.toeneAn) { this.toeneAn = an; merke('buero-toene', an ? '1' : '0'); this.wecke(); this.regle(); return an; }
  /** Läuft der Fernseher oder spricht jemand, schweigt die Musik. */
  leiser(ja) { if (this.leise === ja) return; this.leise = ja; this.regle(); }
  rollen(laut) { if (!this.k) return; const t = this.k.currentTime; this.roll.v.gain.setTargetAtTime(laut * 0.55, t, 0.06); this.roll.b.frequency.setTargetAtTime(260 + laut * 520, t, 0.08); }
  klima(an) { this.klimaAn = an; if (this.k) this.luft.v.gain.setTargetAtTime(an ? 0.12 : 0, this.k.currentTime, 0.5); }

  // ---- Musik: langsamer Takt, elektrisches Klavier, weicher Bass, Besen
  spieleMusik() {
    const k = this.k; if (!k || k.state !== 'running') return;
    if (this.zeit < k.currentTime) this.zeit = k.currentTime + 0.1;
    while (this.zeit < k.currentTime + 0.7) {
      const s = this.schlag % 32, a = AKKORDE[Math.floor(this.schlag / 16) % AKKORDE.length], t = this.zeit + (s % 2 ? 0.045 : 0), an = this.musikAn && !this.leise;
      if (an) {
        if (s % 16 === 0) a.slice(1).forEach((n, i) => this.taste(n, t + i * 0.035, 3.4, 0.1));
        if (s % 16 === 10 && Math.random() < 0.6) a.slice(2).forEach((n, i) => this.taste(n, t + i * 0.02, 1.6, 0.05));
        if (s % 16 === 0 || s % 16 === 7 || (s % 16 === 11 && Math.random() < 0.5)) this.bass(a[0], t);
        if (s % 8 === 0) this.dumpf(t); if (s % 8 === 4) this.besen(t, 0.055, 0.16); if (s % 2 === 0) this.besen(t, 0.014 + Math.random() * 0.01, 0.04);
        if (s % 2 === 0 && Math.random() < 0.2) this.taste(a[1 + Math.floor(Math.random() * 4)] + 12, t, 1.5, 0.045);
      }
      this.zeit += 60 / 72 / 4 * 2 / 2; this.schlag++;
    }
  }
  taste(n, t, dauer, laut) { const k = this.k, v = k.createGain(); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(laut, t + 0.012); v.gain.exponentialRampToValueAtTime(0.0008, t + dauer); v.connect(this.band); for (const [f, g, art] of [[1, 1, 'sine'], [2, 0.22, 'sine'], [1.004, 0.4, 'triangle']]) { const o = k.createOscillator(), h = k.createGain(); o.type = art; o.frequency.value = hz(n) * f; h.gain.value = g; o.connect(h).connect(v); o.start(t); o.stop(t + dauer + 0.05); } }
  bass(n, t) { const k = this.k, o = k.createOscillator(), v = k.createGain(); o.type = 'sine'; o.frequency.value = hz(n); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(0.3, t + 0.02); v.gain.exponentialRampToValueAtTime(0.001, t + 1.1); o.connect(v).connect(this.musik); o.start(t); o.stop(t + 1.2); }
  dumpf(t) { const k = this.k, o = k.createOscillator(), v = k.createGain(); o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.11); v.gain.setValueAtTime(0.38, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.24); o.connect(v).connect(this.musik); o.start(t); o.stop(t + 0.26); }
  besen(t, laut, dauer) { this.zisch(t, dauer, 6200, laut, this.musik, 'highpass'); }

  // ---- Geräusche
  zisch(t, dauer, f, laut, ziel = this.toene, art = 'bandpass', bis = f, q = 0.9) { const k = this.k, s = k.createBufferSource(), b = k.createBiquadFilter(), v = k.createGain(); s.buffer = this.rausch; b.type = art; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (bis !== f) b.frequency.exponentialRampToValueAtTime(bis, t + dauer); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(laut, t + Math.min(0.012, dauer / 4)); v.gain.exponentialRampToValueAtTime(0.0006, t + dauer); s.connect(b).connect(v).connect(ziel); s.start(t, Math.random() * 1.5); s.stop(t + dauer + 0.02); }
  pieps(t, f, dauer, laut, art = 'sine', bis = f) { const k = this.k, o = k.createOscillator(), v = k.createGain(); o.type = art; o.frequency.setValueAtTime(f, t); if (bis !== f) o.frequency.exponentialRampToValueAtTime(bis, t + dauer); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(laut, t + 0.008); v.gain.exponentialRampToValueAtTime(0.0006, t + dauer); o.connect(v).connect(this.toene); o.start(t); o.stop(t + dauer + 0.02); }
  spiele(name, laut = 1) {
    const k = this.k; if (!k || k.state !== 'running' || !this.toeneAn) return;
    const t = k.currentTime + 0.002, z = this, r = Math.random;
    ({
      schritt() { z.zisch(t, 0.07, 260 + r() * 120, 0.55 * laut, z.toene, 'lowpass'); z.zisch(t + 0.012, 0.035, 1700 + r() * 600, 0.05 * laut); },
      hopp() { z.zisch(t, 0.16, 500, 0.12 * laut, z.toene, 'bandpass', 1500); },
      lande() { z.pieps(t, 120, 0.12, 0.4 * laut, 'sine', 55); z.zisch(t, 0.09, 420, 0.3 * laut, z.toene, 'lowpass'); },
      brett() { z.pieps(t, 210, 0.07, 0.35 * laut, 'triangle', 120); z.zisch(t, 0.08, 1500, 0.28 * laut); z.zisch(t + 0.07, 0.06, 900, 0.16 * laut); },
      wink() { z.zisch(t, 0.2, 900, 0.07 * laut, z.toene, 'bandpass', 1900); z.zisch(t + 0.28, 0.2, 1900, 0.06 * laut, z.toene, 'bandpass', 900); z.pieps(t, 660, 0.12, 0.08 * laut); z.pieps(t + 0.12, 880, 0.2, 0.08 * laut); },
      wusch() { z.zisch(t, 0.28, 400, 0.2 * laut, z.toene, 'bandpass', 2400); },
      ping() { z.pieps(t, 988, 0.32, 0.14 * laut); z.pieps(t + 0.07, 1319, 0.42, 0.11 * laut); },
      jubel() { for (let i = 0; i < 14; i++) z.zisch(t + r() * 1.3, 0.2 + r() * 0.3, 900 + r() * 900, 0.06 * laut, z.toene, 'bandpass', 1500 + r() * 700, 4); [523, 659, 784, 1047].forEach((f, i) => z.pieps(t + i * 0.09, f, 0.35, 0.09 * laut, 'triangle')); },
      klatsch() { z.zisch(t, 0.055, 1500 + r() * 500, 0.42 * laut, z.toene, 'bandpass', 1100, 1.4); z.zisch(t + 0.008, 0.09, 2600, 0.1 * laut); },
      robot() { z.pieps(t, [330, 247, 415, 294][Math.floor(r() * 4)], 0.09, 0.09 * laut, 'square'); z.zisch(t, 0.12, 2200, 0.05 * laut, z.toene, 'bandpass', 700, 6); },
      beat() { z.pieps(t, 130, 0.16, 0.5 * laut, 'sine', 45); z.zisch(t + 0.21, 0.09, 3200, 0.2 * laut, z.toene, 'highpass'); },
      puste() { z.zisch(t, 0.34, 900, 0.1 * laut, z.toene, 'bandpass', 420, 2); },
      seufz() { z.zisch(t, 0.8, 1100, 0.12 * laut, z.toene, 'bandpass', 380, 3); z.pieps(t, 260, 0.6, 0.07 * laut, 'triangle', 165); },
      lach() { for (let i = 0; i < 9; i++) z.pieps(t + i * 0.16, 330 - i * 9 + r() * 30, 0.1, 0.12 * laut, 'triangle', 230); },
      klick() { z.zisch(t, 0.025, 3200, 0.4 * laut); z.pieps(t, 1500, 0.02, 0.1 * laut, 'square'); },
      sitz() { z.zisch(t, 0.24, 320, 0.3 * laut, z.toene, 'lowpass', 140); },
      schluck() { for (let i = 0; i < 3; i++) z.pieps(t + 0.35 + i * 0.24, 190, 0.09, 0.2 * laut, 'sine', 330); z.zisch(t + 0.1, 0.3, 2400, 0.05 * laut, z.toene, 'bandpass', 3400, 3); z.zisch(t + 1.25, 0.4, 700, 0.07 * laut, z.toene, 'bandpass', 420, 2); },
      tasse() { z.pieps(t, 2350, 0.22, 0.12 * laut); z.pieps(t, 3170, 0.14, 0.07 * laut); z.zisch(t, 0.03, 2500, 0.12 * laut); },
      mahlen() { z.zisch(t, 0.95, 900, 0.22 * laut, z.toene, 'bandpass', 1300, 2.5); z.pieps(t, 92, 0.95, 0.14 * laut, 'sawtooth', 118); z.zisch(t + 1.05, 1.6, 2600, 0.13 * laut, z.toene, 'highpass'); z.zisch(t + 1.1, 1.6, 480, 0.12 * laut, z.toene, 'lowpass'); },
      blatt() { z.zisch(t, 0.3, 2600, 0.16 * laut, z.toene, 'bandpass', 5200, 0.8); z.zisch(t + 0.2, 0.09, 1500, 0.09 * laut); },
      buch() { z.zisch(t, 0.35, 500, 0.18 * laut, z.toene, 'bandpass', 1600); z.pieps(t + 0.3, 110, 0.12, 0.22 * laut, 'sine', 60); },
      karte() { z.zisch(t, 0.06, 1800, 0.16 * laut); },
    })[name]?.();
  }
}
