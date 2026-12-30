// Der Fernseher in der Kinoecke. Das YouTube-Fenster liegt hinter der 3D-Leinwand und wird genau auf den Bildschirm gelegt.
// Beide Chefs sehen dasselbe Bild. Gesteuert wird über die Nachrichten, die YouTube für eingebettete Videos vorsieht.
import * as T from './three.module.min.js';
import { FERNSEHER } from './etage.js';

const HERKUNFT = 'https://www.youtube.com', B = 1280, H = 720;

export class Fernseher {
  /** hinten: Kasten hinter der Leinwand. sende meldet Pause und Stelle an das Büro. */
  constructor(hinten, { sende, melde, ton }) {
    Object.assign(this, { hinten, sende, melde, ton }); this.film = null; this.gross = false; this.stumm = 0;
    addEventListener('message', e => { if (e.origin === HERKUNFT && this.rahmen && e.source === this.rahmen.contentWindow) this.vonYoutube(e.data); });
    // Browser starten Ton erst nach dem ersten Klick oder Tastendruck.
    for (const art of ['pointerdown', 'keydown']) addEventListener(art, () => { if (this.film?.laeuft && this.zustand !== 1 && this.zustand !== 3) setTimeout(() => this.gleiche(), 50); }, { passive: true });
    const v = new T.Vector3(), f = FERNSEHER; // Ecke oben links und die beiden Kanten, vom Raum aus gesehen
    this.ecke = v.clone().set(f.x + 0.005, f.y + f.h / 2, f.z + f.b / 2); this.rechts = new T.Vector3(0, 0, -f.b); this.runter = new T.Vector3(0, -f.h, 0);
  }
  /** Stand vom Server; versatz ist der Unterschied zwischen eigener und Serveruhr. */
  zeige(film, versatz) {
    this.versatz = versatz; const alt = this.film; this.film = film;
    if (!film) { this.rahmen?.remove(); this.rahmen = null; this.grossbild(false); this.ton?.leiser(false); return; }
    if (alt?.nr !== film.nr) {
      this.rahmen?.remove(); this.bereit = false; this.zustand = -1; this.stelle = 0;
      const q = new URLSearchParams({ enablejsapi: '1', autoplay: film.laeuft ? '1' : '0', start: String(Math.floor(this.soll())), playsinline: '1', rel: '0', hl: 'de', origin: location.origin, ...(film.liste && { list: film.liste }) });
      const r = this.rahmen = document.createElement('iframe');
      Object.assign(r, { width: B, height: H, title: 'YouTube-Video auf dem Fernseher', allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen', referrerPolicy: 'strict-origin-when-cross-origin', src: `${HERKUNFT}/embed/${film.id}?${q}` });
      r.addEventListener('load', () => { let n = 0; const t = setInterval(() => { if (this.bereit || r !== this.rahmen || ++n > 40) return clearInterval(t); this.an({ event: 'listening', id: 1, channel: 'widget' }); }, 250); });
      this.hinten.append(r); this.lautWar = null;
    } else this.gleiche();
    this.ton?.leiser(film.laeuft);
  }
  soll() { const f = this.film; return !f ? 0 : f.laeuft ? f.pos + Math.max(0, (Date.now() + this.versatz - f.seit) / 1000) : f.pos; }
  an(d) { this.rahmen?.contentWindow?.postMessage(JSON.stringify(d), HERKUNFT); }
  befehl(func, ...args) { this.an({ event: 'command', func, args, id: 1, channel: 'widget' }); }
  /** Bringt das eigene Fenster auf den gemeinsamen Stand. */
  gleiche() {
    if (!this.bereit || !this.film) return;
    this.stumm = performance.now() + 1800; // eigene Befehle nicht zurückmelden
    if (Math.abs(this.stelle - this.soll()) > 2.5) this.befehl('seekTo', this.soll(), true);
    this.befehl(this.film.laeuft ? 'playVideo' : 'pauseVideo');
  }
  vonYoutube(roh) {
    let d; try { d = JSON.parse(roh); } catch { return; }
    if (d.event === 'onReady' || d.event === 'initialDelivery') { if (!this.bereit) { this.bereit = true; this.stumm = performance.now() + 3000; this.befehl('unMute'); } }
    if (d.event === 'onError') this.melde([101, 150, 153].includes(d.info) ? 'Dieses Video darf nicht außerhalb von YouTube laufen. Nimm bitte ein anderes.' : 'Das Video lässt sich nicht abspielen.');
    const i = d.info; if (!i || typeof i !== 'object') return;
    if (typeof i.currentTime === 'number') { this.stelle = i.currentTime; this.stelleUm = performance.now(); }
    if (typeof i.duration === 'number') this.dauer = i.duration;
    if (i.videoData?.title && i.videoData.title !== this.titel) { this.titel = i.videoData.title; this.beiTitel?.(this.titel); }
    if (typeof i.playerState === 'number' && i.playerState !== this.zustand) {
      const alt = this.zustand; this.zustand = i.playerState;
      // Nach Laden oder Werbung hinkt das Bild hinterher: einmal aufholen.
      if (this.zustand === 1 && this.film?.laeuft && Math.abs(this.stelle - this.soll()) > 2.5 && performance.now() - (this.geholt ?? -1e5) > 15_000) { this.geholt = performance.now(); this.gleiche(); }
      // Hat jemand im Großbild selbst auf Pause oder Start geklickt, gilt das für beide.
      if (this.film && performance.now() > this.stumm && this.gross && (this.zustand === 1 || this.zustand === 2) && (alt === 1 || alt === 2 || alt === 3) && (this.zustand === 1) !== this.film.laeuft) this.sende({ nr: this.film.nr, pos: this.stelle, laeuft: this.zustand === 1 });
    }
  }
  pause() { const f = this.film; if (f) this.sende({ nr: f.nr, pos: Math.max(0, f.laeuft && this.bereit && this.zustand === 1 ? this.stelle : this.soll()), laeuft: !f.laeuft }); }
  spring(s) { const f = this.film; if (f) this.sende({ nr: f.nr, pos: Math.max(0, this.soll() + s), laeuft: f.laeuft }); }
  /** Groß vor dem Raum, dann lässt sich das Video auch selbst bedienen (Werbung überspringen, Einstellungen). */
  grossbild(an) { an = an && !!this.film; this.gross = an; this.hinten.classList.toggle('gross', an); if (this.rahmen) this.rahmen.style.transform = ''; this.beiGross?.(an); }
  /** Nach jedem Bild: das Video perspektivisch auf den Bildschirm legen und leiser machen, wenn man weiter weg steht. */
  lege(szene) {
    const r = this.rahmen; if (!r) return;
    const w = szene.selbst, d = w ? Math.hypot(w.x - FERNSEHER.x - 4, w.z) : 9, laut = this.gross ? 100 : Math.round(100 * Math.min(1, Math.max(0, 1 - (d - 3) / 17)) ** 1.3);
    if (this.bereit && Math.abs(laut - (this.lautWar ?? -9)) >= 4 && performance.now() - (this.lautUm ?? 0) > 200) { this.lautWar = laut; this.lautUm = performance.now(); this.befehl('setVolume', laut); }
    if (this.gross) return;
    const k = szene.kamera, m = (this.m ??= new T.Matrix4()).multiplyMatrices(k.projectionMatrix, k.matrixWorldInverse), e = m.elements, b2 = szene.breite / 2, h2 = szene.hoehe / 2;
    const spalte = (v, w) => { const x = e[0] * v.x + e[4] * v.y + e[8] * v.z + e[12] * w, y = e[1] * v.x + e[5] * v.y + e[9] * v.z + e[13] * w, q = e[3] * v.x + e[7] * v.y + e[11] * v.z + e[15] * w; return [(x + q) * b2, (q - y) * h2, 0, q]; };
    const a = spalte(this.rechts, 0).map(x => x / B), b = spalte(this.runter, 0).map(x => x / H), c = spalte(this.ecke, 1);
    const vorn = k.position.x > FERNSEHER.x && [c[3], c[3] + a[3] * B, c[3] + b[3] * H, c[3] + a[3] * B + b[3] * H].every(q => q > 0.05);
    const t = vorn ? `matrix3d(${[...a, ...b, 0, 0, 1, 0, ...c].map(x => +x.toFixed(7)).join(',')})` : '';
    if (vorn !== this.vorn) { this.vorn = vorn; r.classList.toggle('versteckt', !vorn); }
    if (t !== this.t) { this.t = t; r.style.transform = t; }
  }
}
