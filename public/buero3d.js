// Das Büro in 3D: ein großer Raum zum Herumlaufen. Die eigene Figur läuft, die Kamera folgt, andere sind live zu sehen.
// Die Szene bekommt nur den Zustand gesagt und meldet, wen man anspricht und wo man steht.
import * as T from './three.module.min.js';
import { Bauer, FARBEN, deko, figur3d, lage, leinwand, leuchte, monitor, pflanze, punktstoff, skateboard, stuhl, tastatur, tisch, vorrat, wandbild, wolke } from './bauteile3d.js';
import { AGENT, CHEF, FERNSEHER, HOCH, LEITUNG, NORD, ORT_CHEF, ORT_LEITUNG, SPERRE, WEIT, baueEtage, platz, sued } from './etage.js';
import { Grundriss, Spur, winkel } from './laufen.js';
import { Automat } from './automat.js';
import { GEHEN, RENNEN, ROLLEN, EMOTES, SITZT, STEHT, bewegeFigur, emote } from './haltung.js';
import { plan as ausflug, stelle } from './ausflug.js';

const { GRUND, WAND, STAHL } = FARBEN, PI = Math.PI;
const HELLIGKEIT = { arbeitet: 1, fertig: 0.95, fehler: 0.85, wartet: 0.62, aus: 0.55, da: 0.95 };
const GROSS = 1.16, TRENNWAND = 1.95, SPRUNG = 4.7, SCHWERE = 13;
const klemme = (w, a, b) => Math.min(b, Math.max(a, w));
const sanft = t => t * t * (3 - 2 * t);
const TASTEN = { KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };

export class Buero3D {
  /** ich: Schlüssel der eigenen Person. Wirft einen Fehler, wenn der Browser kein 3D kann. */
  constructor(kasten, { ich, ansprechen, melde = () => {}, tun = () => {}, aktion = () => {}, ton = null, ruhig = false }) {
    Object.assign(this, { kasten, ich, ansprechen, melde, tun, aktion, ton, ruhig }); kasten.szene = this;
    this.bild = kasten.querySelector('canvas'); this.schilder = kasten.querySelector('.schilder');
    this.r = new T.WebGLRenderer({ canvas: this.bild, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.r.setClearColor('#08080a', 1);
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap; this.r.shadowMap.autoUpdate = false;
    this.szene = new T.Scene(); this.szene.fog = new T.Fog('#08080a', 30, 110);
    this.kamera = new T.PerspectiveCamera(46, 1, 0.2, 320);
    this.raeume = new Map(); this.laeufer = new Map(); this.blasen = new Map(); this.boegen = new Map(); this.pulse = []; this.zeit = 0; this.an = false; this.schmutzig = true;
    this.linien = new T.LineBasicMaterial({ vertexColors: true });
    this.punkte = punktstoff(2.1); this.feinpunkte = punktstoff(1.7);
    this.licht(); this.dingestand = { licht: true, klima: false, tv: null }; this.heiter = 1;
    this.bretter = [1, 2].map(nr => { const m = skateboard(nr), g = new T.Group(), stoff = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }); g.add(m.netz(stoff), m.linien(this.linien)); g.nr = nr; this.szene.add(g); return g; });
    this.etage = null; this.haus = new T.Group(); this.szene.add(this.haus);
    // Kamera: az und neig umkreisen den Blickpunkt, d ist der Abstand
    this.sicht = { az: 0.5, neig: 0.62, d: 26, z: new T.Vector3(0, 1.3, 2) }; this.ziel = { az: 0, neig: 0.3, d: 7.2, z: new T.Vector3(0, 1.3, 6) };
    this.ganz = false; this.gedrueckt = new Set(); this.rennt = false; this.stick = [0, 0]; this.weg = []; this.vorhaben = null; this.gemeldet = ''; this.gemeldetUm = 0;
    this.takte = []; this.gut = 0; this.geduld = 5; this.beruehrt = -1e9;
    for (const art of ['pointermove', 'pointerdown', 'wheel']) kasten.addEventListener(art, () => { this.beruehrt = performance.now(); }, { passive: true });
    this.marke = new T.Mesh(new T.RingGeometry(0.2, 0.27, 32), new T.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0, depthWrite: false })); this.marke.rotation.x = -PI / 2; this.marke.position.y = 0.02; this.szene.add(this.marke);
    this.bedienung();
    this.beobachter = new ResizeObserver(() => this.groesse());
    this.beobachter.observe(kasten);
    this.schleife = this.schleife.bind(this);
  }

  licht() {
    this.himmel = new T.HemisphereLight('#ffffff', '#4a4a54', 1.75); this.szene.add(this.himmel);
    const s = this.sonne = new T.DirectionalLight('#ffffff', 2.5);
    s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03; s.shadow.radius = 3;
    const kante = this.kante = new T.DirectionalLight('#ffffff', 1.7);
    kante.position.set(9, 7, -14);
    this.szene.add(s, s.target, kante);
  }

  // ---------------------------------------------------------------- Zustand
  /** personen: [{ key, art: 'chef'|'leitung'|'agent', rolle, aussehen, status, name, titel, zeile, sitzungen }] */
  stand({ personen, notaus = false, auswahl = null, karten = [] }) {
    this.personen = personen; this.notaus = notaus; this.auswahl = auswahl; this.karten = karten;
    // Die Plätze folgen der Reihenfolge der Einstellung, damit sie auf jedem Bildschirm gleich liegen.
    const team = personen.filter(p => p.art === 'agent').sort((a, b) => Number(a.key.slice(1)) - Number(b.key.slice(1))), n = team.length + 1;
    if (Math.ceil(n / 4) !== this.reihen) { this.reihen = Math.ceil(n / 4); this.baueHaus(n); }
    const da = new Set(['neu']);
    for (const p of personen) {
      da.add(p.key);
      const bauart = JSON.stringify([p.aussehen, p.rolle]);
      let raum = this.raeume.get(p.key);
      if (raum && raum.bauart !== bauart) { this.entferne(p.key); raum = null; }
      if (!raum) { raum = this.neuerRaum(p); raum.bauart = bauart; this.raeume.set(p.key, raum); }
      raum.p = p;
      const [x, q] = p.art === 'agent' ? platz(team.indexOf(p)) : p.art === 'leitung' ? ORT_LEITUNG : ORT_CHEF[p.rolle === 'inhaber' ? 0 : 1];
      raum.ziel.set(x, 0, q);
      if (raum.neu) raum.gruppe.position.copy(raum.ziel);
      this.zeigeStatus(raum);
      if (p.art === 'chef') { const w = this.laeufer.get(p.key); if (w && w.bauart !== JSON.stringify(p.aussehen)) this.kleideUm(w, p.aussehen); }
    }
    if (!this.raeume.has('neu')) this.raeume.set('neu', this.freierRaum());
    const frei = this.raeume.get('neu'), [fx, fz] = platz(n - 1);
    frei.ziel.set(fx, 0, fz); if (frei.neu) frei.gruppe.position.copy(frei.ziel);
    for (const k of [...this.raeume.keys()]) if (!da.has(k)) this.entferne(k);
    for (const k of [...this.laeufer.keys()]) if (!da.has(k)) this.laeuferWeg(k);
    this.baueGrundriss();
    if (!this.laeufer.has(this.ich)) this.betrete();
    this.zeigeKarten(karten); this.zeigeBoegen(); this.zeigeTafel();
    this.r.shadowMap.needsUpdate = true; this.schmutzig = true;
  }
  person(key) { return this.personen?.find(p => p.key === key); }

  baueHaus(n) {
    leere(this.haus, [this.feinpunkte]);
    const e = this.etage = baueEtage(n, this.linien, this.feinpunkte);
    this.haus.add(...e.teile, e.draussen);
    this.leuchtfeuer = leuchte(vorrat().schein, 4.2); this.leuchtfeuer.material.fog = false; this.leuchtfeuer.position.set(...e.spitze); e.draussen.add(this.leuchtfeuer);
    this.automat = new Automat(e.spielbild); this.tafelstand = ''; this.uhrzeit = ''; this.wege = new Map();
    this.sitze = [...e.sitze, ...ORT_CHEF.map(([x, z], i) => ({ x: x - 0.9, z: z - 1.42, r: 0, y: 0.05, vor: [x - 0.9, z - 2.5], pc: i }))]; for (const q of this.sitze) if (q.x < -15 && Math.abs(q.z) < 4) q.kino = true;
    this.baueKlima(e); this.zeigeFernseher(); this.zeigeRegale();
    const s = this.sonne, w = Math.max(WEIT, e.tiefe / 2) + 2;
    s.position.set(-11, 30, e.mitte + 16); s.target.position.set(0, 0, e.mitte);
    Object.assign(s.shadow.camera, { left: -WEIT - 2, right: WEIT + 2, top: w, bottom: -w, near: 1, far: 90 }); s.shadow.camera.updateProjectionMatrix();
    for (const p of [e.led, e.welle, e.stadt.auto, this.luft.material]) p.uniforms.px.value = this.feinheit ?? 1;
    this.ecken = []; for (const x of [-WEIT, WEIT]) for (const [y, q] of [[HOCH, NORD], [0, e.rand[3]]]) this.ecken.push([x, y, q]);
  }
  baueGrundriss() {
    const kaesten = [...this.etage.kaesten], rein = (liste, r) => { for (const [x, q, b, t] of liste) kaesten.push([r.ziel.x + x - b / 2, r.ziel.z + q - t / 2, r.ziel.x + x + b / 2, r.ziel.z + q + t / 2]); };
    for (const r of this.raeume.values()) if (r.p) { rein(SPERRE[r.p.art], r); }
    const stand = JSON.stringify(kaesten);
    if (stand === this.grundstand) return;
    this.grundstand = stand; this.plan = new Grundriss(this.etage.rand, kaesten); this.wege = new Map();
    // Wurde ein Platz genau dort eingerichtet, wo man steht: einen Schritt zur Seite
    const w = this.laeufer.get(this.ich);
    if (w && w.h !== SITZT) { [w.x, w.z] = this.plan.naechster(w.x, w.z); this.weg = []; this.vorhaben = null; }
  }

  // ---------------------------------------------------------------- Räume
  neuerRaum(p) {
    const gruppe = new T.Group(), b = new Bauer(), stoff = new T.MeshLambertMaterial({ vertexColors: true }), figurstoff = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    const raum = { gruppe, stoff, figurstoff, hell: 0.2, ziel: new T.Vector3(), neu: true, phase: Math.random() * 9, auf: this.ruhig ? 1 : 0, dreh: 0 };
    const bau = p.art === 'agent' ? this.agentRaum(b, p, raum) : p.art === 'leitung' ? this.leitungRaum(b, p, raum) : this.chefRaum(b, p, raum);
    const linien = raum.linien = new T.LineBasicMaterial({ vertexColors: true });
    gruppe.add(b.netz(stoff), b.linien(linien));
    // Figur
    const f = raum.figur = figur3d(p.aussehen, figurstoff); raum.sitz = bau.figur;
    f.gruppe.position.set(bau.figur[0], 0, bau.figur[1]); f.gruppe.rotation.y = 0.16; f.gruppe.scale.setScalar(bau.gross ?? 1.12);
    gruppe.add(f.gruppe);
    // Bildschirm
    const m = bau.schirm, v = vorrat();
    raum.code = v.code.clone(); raum.code.offset.y = raum.phase % 1;
    raum.schirm = new T.Mesh(new T.PlaneGeometry(m.breite, m.h), new T.MeshBasicMaterial({ map: v.aus }));
    raum.schirm.position.set(m.x, m.y, m.z); raum.schirm.rotation.y = m.dreh;
    raum.schein = leuchte(v.schein, 3.6); raum.schein.position.set(m.x, m.y, m.z + 0.25); raum.schein.material.opacity = 0;
    gruppe.add(raum.schirm, raum.schein);
    // Lampe an der Wand mit Lichtkegel
    if (bau.lampe) {
      const [lx, ly, lz] = bau.lampe, kegel = new T.CylinderGeometry(0.17, 0.85, ly - 0.04, 28, 1, true), farbe = [];
      for (let i = 0; i < kegel.attributes.position.count; i++) { const h = kegel.attributes.position.getY(i) > 0 ? 0.15 : 0; farbe.push(h, h, h); }
      kegel.setAttribute('color', new T.Float32BufferAttribute(farbe, 3));
      raum.kegel = new T.Mesh(kegel, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      raum.kegel.position.set(lx, (ly + 0.04) / 2, lz);
      const fleck = raum.fleck = new T.Mesh(new T.PlaneGeometry(2.7, 2.1), new T.MeshBasicMaterial({ map: v.schein, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
      fleck.rotation.x = -Math.PI / 2; fleck.position.set(lx, 0.775, bau.figur[1] + 0.55);
      gruppe.add(raum.kegel, fleck);
    }
    // Zeichen über dem Kopf
    raum.zeichen = leuchte(v.haken, 0.55, { addiert: false }); raum.zeichen.position.set(bau.figur[0], 2.42, bau.figur[1]); raum.zeichenY = 2.42;
    gruppe.add(raum.zeichen);
    // Rand, der bei Auswahl leuchtet, und die Fläche zum Anklicken: nur Person und Tisch, damit der Boden daneben frei bleibt
    const [br, ti] = bau.masz, y = 0.03;
    raum.rand = new T.LineLoop(new T.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new T.Vector3(x * (br / 2 - 0.05), y, z * (ti / 2 - 0.05)))), new T.LineBasicMaterial({ color: '#fff', transparent: true, opacity: 0 }));
    raum.treffer = new T.Mesh(new T.BoxGeometry(3, 1.9, 1.7), new T.MeshBasicMaterial({ visible: false })); raum.treffer.position.set(bau.figur[0] + 0.7, 0.95, bau.figur[1] + 0.5); raum.treffer.userData.key = p.key;
    raum.kopfort = new T.Vector3(bau.figur[0], 1.35, bau.figur[1] + 0.4); raum.davor = [bau.figur[0] + 0.95, bau.davor]; // schräg davor, damit man das Gesicht sieht
    gruppe.add(raum.rand, raum.treffer);
    raum.schild = this.neuesSchild(p.key);
    this.szene.add(gruppe);
    return raum;
  }
  /** Rückwand eines Platzes. Steht sie zwischen Kamera und Figur, wird sie durchsichtig. */
  trennwand(b, raum, w, t) {
    const m = raum.trenn = new T.Mesh(new T.PlaneGeometry(w, TRENNWAND), new T.MeshLambertMaterial({ color: '#1b1b20', transparent: true }));
    m.position.set(0, TRENNWAND / 2, -t / 2); m.receiveShadow = true; raum.trennBreit = w; raum.gruppe.add(m);
    const k = new Bauer().strich(0.75, [-w / 2, 0, 0], [-w / 2, TRENNWAND, 0], [w / 2, TRENNWAND, 0], [w / 2, 0, 0]).linien(raum.kante = new T.LineBasicMaterial({ vertexColors: true, transparent: true })); k.position.z = -t / 2; raum.gruppe.add(k);
  }
  wandlampe(b, x, z, wandZ, hoch = 1.86) {
    b.kasten(0.045, 0.045, z - wandZ, STAHL, x, hoch, (z + wandZ) / 2, 0.6).teil(new T.ConeGeometry(0.2, 0.17, 22, 1, true), '#e9e9ec', lage(x, hoch - 0.05, z), 0).teil(new T.ConeGeometry(0.19, 0.16, 22), '#ffffff', lage(x, hoch - 0.055, z));
    return [x, hoch - 0.13, z];
  }
  agentRaum(b, p, raum) {
    const [w, t] = AGENT, saat = Number(p.key.slice(1)) || 1;
    this.trennwand(b, raum, w, t);
    b.kasten(w, 0.03, t, GRUND, 0, -0.03, 0, 0.55);
    b.strich(0.75, [-w / 2, 0, t / 2], [w / 2, 0, t / 2]);
    // Glaswände nur aus Linien
    for (const s of [-1, 1]) b.strich(0.5, [s * w / 2, 0, t / 2], [s * w / 2, 0.55, t / 2], [s * w / 2, 1.72, -t / 2 + 0.5], [s * w / 2, 1.72, -t / 2]);
    stuhl(b, -0.72, -0.55); tisch(b, 0.05, 0.18, 3.1, 0.98); tastatur(b, -0.66, 0.76, 0.3); deko(b, p.aussehen.deko, 0.16, 0.76, 0.42);
    const schirm = monitor(b, 0.98, 0.76, 0.08, 1.12, -0.16);
    pflanze(b, 1.86, 0, -1.45, 0.95, saat); b.kasten(0.95, 0.62, 0.42, '#202025', -1.72, 0, -1.72, 0.5).kasten(0.85, 0.012, 0.012, '#8a8a90', -1.72, 0.3, -1.5, 0);
    deko(b, 'buecher', -1.8, 0.62, -1.72);
    const wand = wandbild(p.rolle, saat, 1.25); wand.position.set(0.72, 1.24, -t / 2 + 0.03); raum.gruppe.add(wand); raum.wand = wand;
    return { figur: [-0.72, -0.42], davor: 1.2, schirm, lampe: this.wandlampe(b, -0.72, -1.4, -t / 2, 1.8), masz: [w, t] };
  }
  /** Der Arbeitsplatz im Eckbüro. Wände, Regal und Sofa gehören zur Etage. */
  chefRaum(b, p, raum) {
    const x = -0.9;
    stuhl(b, x, -1.54, 1.2); tisch(b, 0.2, -0.68, 3.9, 1.12); tastatur(b, x + 0.06, 0.76, -0.54); deko(b, p.aussehen.deko, 0.36, 0.76, -0.4);
    const schirm = monitor(b, 1.25, 0.76, -0.8, 1.35, -0.17), lx = 3.1 * (p.rolle === 'inhaber' ? 1 : -1);
    raum.stehlicht = leuchte(vorrat().schein, 3.2); raum.stehlicht.position.set(lx, 1.7, -3.15); raum.gruppe.add(raum.stehlicht);
    // Schwebende Tafeln: die Claude-Sitzungen, die gerade auf dem PC dieses Chefs laufen
    raum.tafeln = [0, 1, 2].map(i => {
      const bild = leinwand(420, 230), m = new T.Mesh(new T.PlaneGeometry(1.32, 0.723), new T.MeshBasicMaterial({ map: bild, transparent: true, opacity: 0, depthWrite: false }));
      m.position.set(0.35 + (i - 1) * 1.45, 2.5, -0.8 + Math.abs(i - 1) * 0.12); m.rotation.set(-0.12, (1 - i) * 0.16, 0); m.visible = false; m.bild = bild;
      raum.gruppe.add(m); return m;
    });
    return { figur: [x, -1.4], davor: 0.55, schirm, gross: 1.2, masz: CHEF };
  }
  leitungRaum(b, p, raum) {
    const [w, t] = LEITUNG, tb = 3.5;
    this.trennwand(b, raum, w, t);
    b.kasten(w, 0.03, t, '#1d1d22', 0, -0.03, 0, 0.6).strich(0.85, [-w / 2, 0, t / 2], [w / 2, 0, t / 2]);
    // Aufgabentafel an der Wand
    const bx = -w / 2 + 1.9;
    b.kasten(2.9, 1.3, 0.06, '#101013', bx, 0.42, -t / 2 + 0.06, 0.85);
    for (const s of [-1, 1]) b.strich(0.45, [bx + s * 0.48, 0.5, -t / 2 + 0.1], [bx + s * 0.48, 1.64, -t / 2 + 0.1]);
    for (let i = 0; i < 3; i++) b.strich(0.95, [bx - 1.3 + i * 0.96, 1.58, -t / 2 + 0.1], [bx - 0.95 + i * 0.96, 1.58, -t / 2 + 0.1]);
    raum.brett = [bx, -t / 2 + 0.11]; raum.karten = new T.Group(); raum.gruppe.add(raum.karten);
    const x = -0.05;
    stuhl(b, x, -0.6, 1.1); tisch(b, x + 0.7, 0.2, tb, 1.02); tastatur(b, x + 0.06, 0.76, 0.32); deko(b, p.aussehen.deko, x + 0.98, 0.76, 0.46);
    const schirm = monitor(b, x + 1.75, 0.76, 0.08, 1.2, -0.17);
    pflanze(b, w / 2 - 0.55, 0, -1.35, 1.05, 12);
    return { figur: [x, -0.46], davor: 1.3, schirm, gross: 1.16, lampe: this.wandlampe(b, x, -1.45, -t / 2, 1.82), masz: [w, t] };
  }
  freierRaum() {
    const gruppe = new T.Group(), b = new Bauer(), [w, t] = AGENT, punkte = [];
    b.kasten(w, 0.03, t, '#121215', 0, -0.03, 0, 0.4);
    for (let i = 0; i <= 30; i++) { const k = i / 30 - 0.5; for (const s of [-1, 1]) punkte.push([k * (w - 0.5), 0.03, s * (t / 2 - 0.25), 0.8], [s * (w / 2 - 0.25), 0.03, k * (t - 0.5), 0.8]); }
    const raum = { gruppe, neu: true, ziel: new T.Vector3(), auf: this.ruhig ? 1 : 0, phase: 0, davor: [0, 1.1], sitz: [0, 0] };
    raum.plus = leuchte(vorrat().plus, 1.15, { addiert: false }); raum.plus.position.set(0, 0.95, 0);
    raum.treffer = new T.Mesh(new T.BoxGeometry(1.3, 1.6, 1), new T.MeshBasicMaterial({ visible: false })); raum.treffer.position.y = 0.8; raum.treffer.userData.key = 'neu';
    gruppe.add(b.netz(new T.MeshLambertMaterial({ vertexColors: true })), b.linien(this.linien), wolke(punkte, this.punkte), raum.plus, raum.treffer);
    raum.schild = this.neuesSchild('neu'); raum.schild.name.textContent = 'Agent einstellen'; raum.schild.classList.add('frei');
    this.szene.add(gruppe);
    return raum;
  }
  entferne(key) {
    const r = this.raeume.get(key);
    if (!r) return;
    this.szene.remove(r.gruppe); leere(r.gruppe, [this.linien, this.punkte, this.feinpunkte]); r.code?.dispose(); r.schild.remove(); this.raeume.delete(key);
    this.bogenWeg(key);
  }

  zeigeStatus(raum) {
    const p = raum.p, v = vorrat(), s = this.notaus && p.art !== 'chef' ? 'wartet' : p.status, f = raum.figur;
    raum.status = s; raum.tippt = s === 'arbeitet' && !this.notaus;
    raum.zielHell = (HELLIGKEIT[s] ?? 0.5) * (this.notaus && p.art !== 'chef' ? 0.6 : 1);
    raum.schirm.material.map = { arbeitet: raum.code, fertig: v.fertig, fehler: v.fehler }[s] ?? v.aus;
    raum.schein.material.color.set(s === 'fehler' ? '#ff5a4d' : '#fff');
    raum.zielSchein = { arbeitet: 0.4, fertig: 0.42, fehler: 0.5 }[s] ?? 0;
    raum.schlaeft = s === 'wartet' && p.art === 'agent';
    f.mund.froh.visible = s === 'fertig'; f.mund.sorge.visible = s === 'fehler'; f.mund.ruhig.visible = s !== 'fertig' && s !== 'fehler';
    raum.zeichen.visible = p.art !== 'chef' && (s === 'fertig' || s === 'fehler' || raum.schlaeft);
    raum.zeichen.material.map = s === 'fehler' ? v.alarm : s === 'fertig' ? v.haken : v.schlaf;
    // Schild
    const d = raum.schild;
    d.dataset.status = p.art === 'chef' ? (p.status === 'aus' ? 'aus' : 'da') : s; d.dataset.art = p.art;
    if (d.stand !== `${p.name}|${p.titel}|${p.zeile}`) { d.stand = `${p.name}|${p.titel}|${p.zeile}`; d.voll = p.name; d.name.textContent = d.gezeigt = p.name; d.titel.textContent = p.titel; d.zeile.textContent = p.zeile; d.setAttribute('aria-label', `${p.name}, ${p.titel}: ${p.zeile}`); }
    d.classList.toggle('gewaehlt', p.key === this.auswahl);
    if (raum.tafeln) this.zeigeTafeln(raum, p.sitzungen ?? []);
  }
  zeigeTafeln(raum, sitzungen) {
    const n = Math.min(3, sitzungen.length), felder = { 1: [1], 2: [0, 1], 3: [0, 1, 2] }[n] ?? [];
    raum.tafeln.forEach((m, i) => {
      const s = sitzungen[felder.indexOf(i)];
      m.zeigt = !!s;
      if (!s) return;
      m.visible = true;
      const stand = JSON.stringify([s.projekt, s.tut, s.datei, s.aktiv]);
      if (m.stand === stand) return;
      m.stand = stand;
      m.bild.male((g, b, h) => {
        g.fillStyle = 'rgba(10,10,12,.86)'; g.strokeStyle = s.aktiv ? 'rgba(255,255,255,.9)' : 'rgba(255,255,255,.35)'; g.lineWidth = 2.5; g.beginPath(); g.roundRect(4, 4, b - 8, h - 8, 18); g.fill(); g.stroke();
        const zeile = (t, y, staerke, groesse, farbe) => { g.font = `${staerke} ${groesse}px Overpass, "Segoe UI", sans-serif`; g.fillStyle = farbe; let x = t; while (x.length > 3 && g.measureText(x).width > b - 60) x = `${x.slice(0, -2)}…`.replace('……', '…'); g.fillText(x, 30, y); };
        zeile(s.projekt, 64, 720, 36, '#fff'); zeile(s.tut, 122, 500, 29, s.aktiv ? '#fff' : '#a0a0a5'); zeile(s.datei || s.zusatz || '', 172, 500, 25, '#a0a0a5');
      });
    });
  }
  /** Echte Aufgaben als Karten am Brett: offen, in Arbeit, fertig. */
  zeigeKarten(karten) {
    const raum = [...this.raeume.values()].find(r => r.brett);
    if (!raum) return;
    const stand = JSON.stringify(karten);
    if (raum.kartenstand === stand) return;
    raum.kartenstand = stand; leere(raum.karten);
    const b = new Bauer(), [bx, z] = raum.brett;
    karten.forEach((n, sp) => { for (let i = 0; i < Math.min(n, 6); i++) b.kasten(0.36, 0.26, 0.025, ['#3a3a42', '#ffffff', '#85858d'][sp], bx - 1.13 + sp * 0.96 + (i % 2) * 0.41, 1.21 - Math.floor(i / 2) * 0.33, z + 0.015, 0.6); });
    if (b.p.length) raum.karten.add(b.netz(raum.stoff, false), b.linien(this.linien));
  }
  /** Anzeigetafel über der Kaffeebar: wie viele gerade was tun. */
  zeigeTafel() {
    const zahl = s => this.personen.filter(p => p.art !== 'chef' && p.status === s).length, werte = [['Arbeiten', zahl('arbeitet')], ['Warten', zahl('wartet')], ['Fertig', zahl('fertig')], ['Fehler', zahl('fehler')]];
    const stand = JSON.stringify([werte, this.notaus]);
    if (stand === this.tafelstand) return;
    this.tafelstand = stand;
    this.etage.tafel.male((g, b, h) => {
      g.fillStyle = '#0a0a0c'; g.fillRect(0, 0, b, h); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 5; g.strokeRect(4, 4, b - 8, h - 8); g.textAlign = 'center';
      const zeile = (t, x, y, staerke, groesse, farbe) => { g.font = `${staerke} ${groesse}px Overpass, "Segoe UI", sans-serif`; g.fillStyle = farbe; g.fillText(t, x, y); };
      if (this.notaus) { zeile('Not-Aus', b / 2, 160, 760, 110, '#ff5a4d'); zeile('Alle Arbeiten sind angehalten', b / 2, 236, 520, 44, '#fff'); return; }
      werte.forEach(([t, n], i) => { const x = b / 8 + i * b / 4; zeile(String(n), x, 178, 760, 132, t === 'Fehler' && n ? '#ff5a4d' : n ? '#fff' : '#6a6a73'); zeile(t, x, 246, 520, 40, '#a0a0a5'); });
    });
  }

  // ---------------------------------------------------------------- Lichtbögen: wer gerade für wen arbeitet
  ort(key) { const r = this.raeume.get(key); return r && r.kopfort.clone().add(r.ziel); }
  kurve(von, nach) { const a = this.ort(von), b = this.ort(nach); if (!a || !b) return null; const m = a.clone().lerp(b, 0.5); m.y += 1.1 + a.distanceTo(b) * 0.2; m.z += 1.6; return new T.QuadraticBezierCurve3(a, m, b); }
  zeigeBoegen() {
    const l = this.personen.find(p => p.art === 'leitung');
    for (const p of this.personen) {
      if (p.art !== 'agent') continue;
      const soll = l && p.status === 'arbeitet' && !this.notaus, k = soll && `${l.key}|${this.raeume.get(p.key).ziel.toArray()}`;
      if (this.boegen.get(p.key)?.k === k) continue;
      this.bogenWeg(p.key);
      if (!soll) continue;
      const kurve = this.kurve(l.key, p.key); if (!kurve) continue;
      const n = Math.round(kurve.getLength() * 5), g = wolke(Array.from({ length: n }, (_, i) => { const q = kurve.getPoint(i / (n - 1)); return [q.x, q.y, q.z, 0.42 * Math.sin(Math.PI * i / (n - 1)) + 0.05]; }), this.punkte), licht = leuchte(vorrat().schein, 0.42);
      this.szene.add(g, licht); this.boegen.set(p.key, { k, kurve, g, licht, t: Math.random() });
    }
  }
  bogenWeg(key) { const b = this.boegen.get(key); if (b) { this.szene.remove(b.g, b.licht); b.g.geometry.dispose(); b.licht.material.dispose(); this.boegen.delete(key); } }
  /** Ein Licht fliegt von einer Person zur anderen, etwa bei einer Nachricht. */
  puls(von, nach) {
    if (this.ruhig || !this.an || this.pulse.length > 12) return;
    const kurve = this.kurve(von, nach); if (!kurve) return;
    const licht = leuchte(vorrat().schein, 0.95), schweif = [0, 1, 2, 3].map(i => leuchte(vorrat().schein, 0.55 - i * 0.1));
    this.szene.add(licht, ...schweif); this.pulse.push({ kurve, licht, schweif, t: 0 });
  }

  // ---------------------------------------------------------------- Laufende Figuren
  neuerLaeufer(key, ort) {
    const p = this.person(key), w = { key, x: ort.x, z: ort.z, r: ort.r ?? PI, h: ort.h ?? STEHT, k: +ort.k || 0, s: ort.s ?? 0, hoch: 0, vy: 0, y: 0, tempo: 0, schritt: 0, t: Math.random() * 9, gruppe: new T.Group(), stoff: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }) };
    const schatten = new T.Mesh(new T.CircleGeometry(0.36, 24), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.42, depthWrite: false })); schatten.rotation.x = -PI / 2; schatten.position.y = 0.012; w.schatten = schatten;
    w.gruppe.add(schatten);
    if (key !== this.ich) { w.treffer = new T.Mesh(new T.BoxGeometry(0.9, 2, 0.9), new T.MeshBasicMaterial({ visible: false })); w.treffer.position.y = 1; w.treffer.userData.key = key; w.gruppe.add(w.treffer); }
    this.kleideUm(w, p.aussehen); this.szene.add(w.gruppe); this.laeufer.set(key, w);
    const raum = this.raeume.get(key); if (raum) raum.figur.gruppe.visible = false; // am Schreibtisch sitzt dann niemand
    this.schmutzig = true; this.r.shadowMap.needsUpdate = true;
    return w;
  }
  kleideUm(w, aussehen) {
    if (w.f) { w.gruppe.remove(w.f.gruppe); leere(w.f.gruppe, [w.stoff]); }
    w.bauart = JSON.stringify(aussehen);
    const f = w.f = figur3d(aussehen, w.stoff, true); f.zu.visible = f.mund.sorge.visible = f.mund.froh.visible = false; f.gruppe.scale.setScalar(GROSS); w.gruppe.add(f.gruppe);
    const b = new Bauer().teil(new T.CylinderGeometry(0.052, 0.045, 0.105, 14), '#ececef', lage(0, 0, 0)).teil(new T.TorusGeometry(0.03, 0.01, 6, 12), '#ececef', lage(0.058, 0, 0));
    w.tasse = b.netz(w.stoff, false); w.tasse.position.set(0.05, -0.42, 0.13); w.tasse.rotation.x = 1.05; f.rechts.add(w.tasse);
  }
  laeuferWeg(key) {
    const w = this.laeufer.get(key); if (!w) return;
    this.szene.remove(w.gruppe); leere(w.gruppe); this.laeufer.delete(key);
    const raum = this.raeume.get(key); if (raum) raum.figur.gruppe.visible = true;
    this.schmutzig = true; this.r.shadowMap.needsUpdate = true;
  }
  /** Man kommt am Hauptweg herein, der Inhaber links, der Partner rechts, und blickt zum Teamleiter. */
  betrete() {
    if (!this.person(this.ich)) return;
    const [x, q] = this.plan.naechster(this.person(this.ich).rolle === 'inhaber' ? -0.5 : 0.5, 6);
    this.neuerLaeufer(this.ich, { x, z: q, r: PI }); this.ziel.z.set(x, 1.3, q);
  }
  /** Meldung von jemand anderem: { id, x, z, r, h, k } oder { id, weg: true }. */
  raum(d) {
    const key = `c${d.id}`;
    if (key === this.ich || !this.personen) return;
    if (d.weg) return this.laeuferWeg(key);
    if (!this.person(key)) return;
    const w = this.laeufer.get(key) ?? this.neuerLaeufer(key, d);
    (w.spur ??= new Spur()).neu(d, performance.now()); w.h = d.h; w.k = +d.k || 0; w.s = d.s ?? 0; w.tritt = w.tempo > 1; w.arbeitet = d.h === SITZT && this.sitze.some(q => q.pc != null && Math.hypot(q.x - d.x, q.z - d.z) < 0.3); this.schmutzig = true;
  }
  /** Alle bekannten Orte auf einmal, etwa nach dem Laden. */
  raumStand(liste) { const da = new Set(liste.map(d => `c${d.id}`)); for (const k of [...this.laeufer.keys()]) if (k !== this.ich && k[0] === 'c' && !da.has(k)) this.laeuferWeg(k); liste.forEach(d => this.raum(d)); this.gemeldet = ''; }

  // ---------------------------------------------------------------- Selbst laufen
  get selbst() { return this.laeufer.get(this.ich); }
  /** Läuft zu einem Ort. danach wird bei der Ankunft ausgeführt. */
  laufe(x, q, danach = null) {
    const w = this.selbst; if (!w) return;
    this.steheAuf(); this.weg = this.plan.weg(w.x, w.z, x, q); this.vorhaben = danach; this.ganz = false; this.schmutzig = true;
    const e = this.weg.at(-1); if (e) { this.marke.position.set(e[0], 0.02, e[1]); this.marke.material.opacity = 0.9; }
  }
  /** Läuft zu einer Person und spricht sie an. Beim zweiten Aufruf unterwegs geht es sofort los. */
  geheZu(key) {
    if (key === this.ich) return;
    if (this.vorhaben?.key === key) { const v = this.vorhaben; this.vorhaben = null; this.weg = []; return v.tu(); }
    const l = this.laeufer.get(key), r = this.raeume.get(key), w = this.selbst; if (!r || !w) return;
    const tu = () => { this.wende(key); this.ansprechen(key); };
    if (l) { const a = Math.atan2(w.x - l.x, w.z - l.z); return this.laufe(l.x + Math.sin(a) * 1.1, l.z + Math.cos(a) * 1.1, { key, tu }); }
    this.laufe(r.ziel.x + r.davor[0], r.ziel.z + r.davor[1], { key, tu });
  }
  ortVon(key) { const l = this.laeufer.get(key); if (l) return [l.x, l.z]; const r = this.raeume.get(key); return r && [r.ziel.x + r.sitz[0], r.ziel.z + r.sitz[1]]; }
  wende(key) { const o = this.ortVon(key), w = this.selbst; if (!o || !w || w.h === SITZT) return; w.soll = Math.atan2(o[0] - w.x, o[1] - w.z); const d = winkel(this.ziel.az + PI, w.soll); if (Math.abs(d) > 0.9) { this.ziel.az += d - Math.sign(d) * 0.45; this.schwenkt = true; } }
  setze(sitz) {
    const w = this.selbst; this.weg = []; this.vorhaben = null; Object.assign(w, { x: sitz.x, z: sitz.z, r: sitz.r, soll: null, h: SITZT, sitz, tempo: 0, vx: 0, vz: 0, arbeitet: sitz.pc != null }); this.klang('sitz', w); this.schmutzig = true;
    if (sitz.kino) { this.ziel.az += winkel(this.ziel.az, PI / 2 + (sitz.r === -PI / 2 ? 0 : sitz.r === 0 ? -0.35 : 0.35)); this.ziel.neig = 0.14; this.ziel.d = 4.2; this.schwenkt = true; }
    else if (sitz.pc != null) { this.ziel.az += winkel(this.ziel.az, PI + 0.5); this.ziel.neig = 0.34; this.ziel.d = 4.4; this.schwenkt = true; }
  }
  steheAuf() { const w = this.selbst; if (!w) return; if (w.h === SITZT) { [w.x, w.z] = this.plan.naechster(...w.sitz.vor); if (w.sitz.kino || w.sitz.pc != null) { this.ziel.neig = 0.3; this.ziel.d = 7.2; } } w.h = STEHT; w.sitz = null; w.arbeitet = false; if (this.automat?.an) this.automat.ende(); }
  geste(h) { const w = this.selbst, e = emote(h); if (!w || !e || w.h === SITZT || this.automat.an) return; this.weg = []; this.vorhaben = null; w.h = w.h === h ? STEHT : h; w.gesteBis = e.dauer ?? Infinity; w.vx = w.vz = 0; this.schmutzig = true; }
  springe() { const w = this.selbst; if (!w || w.hoch > 0 || this.automat.an) return; if (w.h !== STEHT) { this.steheAuf(); } w.vy = w.s ? SPRUNG * 1.08 : SPRUNG; w.hoch = 0.001; this.schmutzig = true; }
  /** Ein Schluck aus der Tasse. Nach dem fünften ist sie leer. */
  trinke() {
    const w = this.selbst; if (!w || w.k !== 1) return;
    w.k = 2; this.klang('schluck', w); this.schmutzig = true;
    setTimeout(() => { if (w.k !== 2) return; w.schluecke = (w.schluecke ?? 5) - 1; w.k = w.schluecke > 0 ? 1 : 0; this.wachBis = performance.now() + 60_000; if (!w.k) { this.klang('tasse', w); this.aktion('hinweis', 'Ausgetrunken. Der Kaffee macht dich eine Minute lang schneller.'); } this.schmutzig = true; }, 1300);
  }
  /** Kaffee kochen dauert einen Augenblick, dann ist die Tasse voll. */
  braue() {
    const w = this.selbst, e = this.etage; if (this.braut) return;
    [w.x, w.z] = this.plan.naechster(...e.kaffee); w.soll = PI / 2; w.h = STEHT; this.weg = []; this.braut = performance.now() + 2900; this.klang('mahlen', w);
    setTimeout(() => { this.braut = 0; w.k = 1; w.schluecke = 5; this.klang('tasse', w); this.schmutzig = true; }, 2900);
  }
  /** Skateboard von der Wand nehmen oder zurückhängen. */
  brett(nr) { const w = this.selbst; w.s = w.s === nr ? 0 : nr; w.vx = w.vz = 0; if (w.h !== STEHT) w.h = STEHT; this.klang('brett', w); this.schmutzig = true; }
  klang(name, w, staerke = 1) { if (!this.ton) return; const h = this.selbst, d = h && w ? Math.hypot(w.x - h.x, w.z - h.z) : 0, laut = staerke * Math.max(0, 1 - d / 15) ** 1.6; if (laut > 0.02) this.ton.spiele(name, laut); }
  /** Was sich von hier aus tun lässt, das Naheliegendste zuerst. zweit ist die zweite Möglichkeit auf Taste Q. */
  sucheTun() {
    const w = this.selbst, e = this.etage; if (!w || !e) return null;
    if (this.automat.an) return { id: 'automat', text: 'Spiel beenden', tu: () => this.automat.ende() };
    if (this.braut) return { id: 'braut', text: 'Kaffee läuft …', tu: () => {} };
    const trink = w.k === 1 && { id: 'trinken', text: 'Kaffee trinken', tu: () => this.trinke() }, tv = this.dingestand.tv;
    if (w.h === SITZT) {
      const auf = { id: 'auf', text: 'Aufstehen', tu: () => this.steheAuf() };
      if (w.sitz?.pc != null) return { id: 'todo', text: 'To-do-Liste öffnen', tu: () => this.aktion('todo'), zweit: auf };
      if (w.sitz?.kino) return tv ? { id: 'kino', text: 'Fernseher groß ansehen', tu: () => this.aktion('kino'), zweit: trink || { id: 'tv', text: 'Anderes Video', tu: () => this.aktion('tv') } } : { id: 'tv', text: 'YouTube-Video einschalten', tu: () => this.aktion('tv'), zweit: trink || auf };
      return trink ? { ...trink, zweit: auf } : auf;
    }
    let best = null, wert = 1;
    const pruefe = (x, q, weit, id, text, tu) => { const d = Math.hypot(w.x - x, w.z - q) / weit; if (d < wert) { wert = d; best = { id, text, tu }; } };
    for (const [key, r] of this.raeume) {
      if (key === this.ich) continue;
      const [x, q] = this.ortVon(key);
      if (key === 'neu') pruefe(x, q, 1.7, key, 'Agent einstellen', () => this.ansprechen(key));
      else if (r.p.status !== 'aus' || this.laeufer.has(key)) pruefe(x, q, 3.1, key, this.auswahl === key && key[0] === 'a' ? `${r.p.name.split(' ')[0]} schreiben` : `Mit ${r.p.name.split(' ')[0]} sprechen`, () => { this.wende(key); this.ansprechen(key); });
    }
    const ichbin = this.person(this.ich)?.rolle === 'inhaber' ? 0 : 1;
    for (const [i, s] of this.sitze.entries()) if ((s.pc == null || s.pc === ichbin) && ![...this.laeufer.values()].some(l => l !== w && l.h === SITZT && Math.hypot(l.x - s.x, l.z - s.z) < 0.4)) pruefe(s.pc != null ? s.vor[0] : s.x, s.pc != null ? s.z - 0.6 : s.z, s.pc != null ? 1.6 : 1.25, `sitz${i}`, s.pc != null ? 'An den PC setzen' : 'Hinsetzen', () => this.setze(s));
    pruefe(...e.kaffee, 1.35, 'kaffee', w.k ? 'Tasse abstellen' : 'Kaffee machen', () => { if (w.k) { w.k = 0; this.klang('tasse', w); } else this.braue(); });
    pruefe(...e.automat, 1.1, 'automat', 'Eine Runde spielen', () => { [w.x, w.z] = this.plan.naechster(...e.automat); w.soll = -PI / 2; w.h = STEHT; this.weg = []; this.automat.beginne(); });
    pruefe(-22.4, 0, 1.5, 'tv', tv ? 'Fernseher bedienen' : 'YouTube-Video einschalten', () => this.aktion('tv'));
    for (const [i, r] of e.regale.entries()) pruefe(...r.ort, 1.7, `regal${i}`, 'Berichte aus dem Regal nehmen', () => { w.soll = r.blick; this.aktion('regal'); });
    for (const [i, q] of e.schalter.entries()) pruefe(...q.vor, 0.95, `licht${i}`, this.dingestand.licht ? 'Licht dimmen' : 'Licht anmachen', () => { this.klang('klick', w); this.aktion('licht', !this.dingestand.licht); });
    for (const [i, q] of e.klima.entries()) pruefe(q.x + q.vx * 0.6, q.z + q.vz * 0.6, 1.1, `klima${i}`, this.dingestand.klima ? 'Klimaanlage ausschalten' : 'Klimaanlage einschalten', () => { this.klang('klick', w); this.aktion('klima', !this.dingestand.klima); });
    for (const o of e.brettort) if (w.s === o.nr) pruefe(...o.vor, 1.6, `brett${o.nr}`, 'Skateboard zurückhängen', () => this.brett(o.nr)); else if (!w.s && ![...this.laeufer.values()].some(l => l.s === o.nr)) pruefe(...o.vor, 0.95, `brett${o.nr}`, 'Skateboard nehmen', () => this.brett(o.nr));
    // Vor einem Agent: mit Q ins Mikrofon sprechen
    if (best && best.id[0] === 'a' && /^a\d+$/.test(best.id)) return { ...best, zweit: { id: 'reden', text: 'Reden', tu: () => { this.wende(best.id); this.aktion('reden', Number(best.id.slice(1))); } } };
    return best ? (trink && best.id !== 'kaffee' ? { ...best, zweit: trink } : best) : trink || null;
  }
  nutze(zweite = false) { let t = this.sucheTun(); if (zweite) t = t?.zweit; if (!t) return; this.weg = []; this.vorhaben = null; t.tu(); this.schmutzig = true; }

  /** Eingaben auswerten und die eigene Figur bewegen. dt ist die echte Zeit. */
  gehe(dt) {
    const w = this.selbst; if (!w) return false;
    let rechts = this.stick[0], vor = this.stick[1], von = [w.x, w.z];
    for (const t of this.gedrueckt) { rechts += TASTEN[t][0]; vor += TASTEN[t][1]; }
    const staerke = Math.min(1, Math.hypot(rechts, vor));
    // Sprung: auf dem Brett etwas höher
    if (w.vy || w.hoch > 0) { w.hoch += w.vy * dt; w.vy -= SCHWERE * dt; if (w.hoch <= 0) w.hoch = w.vy = 0; }
    const flott = performance.now() < (this.wachBis ?? 0) ? 1.2 : 1; w.tritt = false;
    if (this.automat.an) { this.automat.takt(dt); w.tempo = 0; }
    else if (this.braut) this.weg = [];
    else if (w.s && w.h !== SITZT && !this.weg.length) {
      // Skateboard: Schwung aufbauen, in Kurven legen, ausrollen
      if (staerke > 0.12) {
        if (w.h !== STEHT) this.steheAuf(); this.vorhaben = null; this.ganz = false;
        const a = this.sicht.az + PI - Math.atan2(rechts, vor), v = (this.rennt || this.stickRennt ? ROLLEN : ROLLEN * 0.72) * flott * staerke, z = 1 - Math.exp(-dt * 1.9);
        w.vx = (w.vx ?? 0) + (Math.sin(a) * v - (w.vx ?? 0)) * z; w.vz = (w.vz ?? 0) + (Math.cos(a) * v - (w.vz ?? 0)) * z; w.tritt = true;
        if (!this.zieht) this.ziel.az += Math.sin(winkel(this.ziel.az + PI, a)) * 1.1 * staerke * dt;
      } else { const b = Math.exp(-dt * 0.75); w.vx = (w.vx ?? 0) * b; w.vz = (w.vz ?? 0) * b; if (Math.hypot(w.vx, w.vz) < 0.12) w.vx = w.vz = 0; }
      if (w.vx || w.vz) {
        const v = Math.hypot(w.vx, w.vz); [w.x, w.z] = this.plan.schritt(w.x, w.z, w.vx * dt, w.vz * dt);
        const echt = Math.hypot(w.x - von[0], w.z - von[1]) / Math.max(dt, 0.001); if (echt < v * 0.6) { if (v > 3) this.klang('brett', w, 0.7); w.vx = (w.x - von[0]) / Math.max(dt, 0.001) * 0.6; w.vz = (w.z - von[1]) / Math.max(dt, 0.001) * 0.6; }
        if (v > 0.3) w.soll = Math.atan2(w.vx, w.vz);
      }
    } else if (staerke > 0.12) {
      if (w.h !== STEHT) this.steheAuf();
      this.weg = []; this.vorhaben = null; this.ganz = false;
      const a = this.sicht.az + PI - Math.atan2(rechts, vor), v = (this.rennt || this.stickRennt ? RENNEN : GEHEN) * flott * staerke * dt;
      [w.x, w.z] = this.plan.schritt(w.x, w.z, Math.sin(a) * v, Math.cos(a) * v); w.soll = a;
      // Die Kamera dreht sich langsam hinter die Figur, außer man läuft auf sie zu.
      if (!this.zieht) this.ziel.az += Math.sin(winkel(this.ziel.az + PI, a)) * 0.85 * staerke * dt;
    } else if (this.weg.length) {
      let rest = (this.weg.length > 1 || Math.hypot(this.weg[0][0] - w.x, this.weg[0][1] - w.z) > 1.3 ? RENNEN * (w.s ? 1.35 : 1) : GEHEN) * flott * dt; w.vx = w.vz = 0; w.tritt = !!w.s;
      while (rest > 0 && this.weg.length) {
        const [x, q] = this.weg[0], d = Math.hypot(x - w.x, q - w.z);
        if (d > 0.02) w.soll = Math.atan2(x - w.x, q - w.z);
        if (d <= rest) { w.x = x; w.z = q; rest -= d; this.weg.shift(); } else { w.x += (x - w.x) / d * rest; w.z += (q - w.z) / d * rest; rest = 0; }
      }
      if (!this.weg.length) { const v = this.vorhaben; this.vorhaben = null; v?.tu(); }
    }
    if (w.h > SITZT && (w.gesteBis -= dt) <= 0) w.h = STEHT;
    if (w.soll != null) { const d = winkel(w.r, w.soll); w.r = winkel(0, w.r + d * (1 - Math.exp(-dt * 12))); if (Math.abs(d) < 0.01) w.soll = null; }
    w.tempo += (Math.hypot(w.x - von[0], w.z - von[1]) / Math.max(dt, 0.001) - w.tempo) * (1 - Math.exp(-dt * 14));
    return staerke > 0.12 || this.weg.length > 0 || w.soll != null || w.tempo > 0.05 || w.h > SITZT || w.hoch > 0 || w.k === 2 || !!this.braut || this.automat.an;
  }
  meldeOrt(jetzt) {
    const w = this.selbst; if (!w || jetzt - this.gemeldetUm < 100) return;
    const o = { x: +w.x.toFixed(2), z: +w.z.toFixed(2), r: +w.r.toFixed(2), h: w.h, k: w.k, y: +w.hoch.toFixed(2), s: w.s }, s = JSON.stringify(o);
    if (s === this.gemeldet) return;
    this.gemeldet = s; this.gemeldetUm = jetzt; this.melde(o);
  }
  sitzhoehe(w) { return this.sitze.reduce((a, b) => (Math.hypot(b.x - w.x, b.z - w.z) < Math.hypot(a.x - w.x, a.z - w.z) ? b : a)).y; }
  /** Agents ohne Aufgabe gehen ab und zu los. Kommt Arbeit, laufen sie zurück. */
  spaziere(jetzt) {
    if (this.ruhig) return;
    for (const [key, r] of this.raeume) {
      if (r.p?.art !== 'agent') continue;
      const id = Number(key.slice(1)), frei = r.p.status === 'wartet' && !this.notaus && this.ganzDa, p = frei && ausflug(id, jetzt, this.etage.ziele); let w = this.laeufer.get(key), o = null;
      if (p) {
        let weg = this.wege.get(key); if (weg?.s !== p.schluessel) { const sitz = [r.ziel.x + r.sitz[0], r.ziel.z + r.sitz[1]]; weg = { s: p.schluessel, p: [sitz, ...this.plan.weg(...sitz, ...p.ort)] }; this.wege.set(key, weg); }
        o = stelle(p, weg.p);
      }
      if (!o) { if (w) this.laeuferWeg(key); continue; }
      if (!w) { w = this.neuerLaeufer(key, { ...o, r: o.r ?? 0 }); w.agent = true; w.gruppe.visible = true; }
      const d = Math.hypot(o.x - w.x, o.z - w.z), dt = Math.max(0.001, (jetzt - (w.zuletzt ?? jetzt)) / 1000); w.zuletzt = jetzt; w.x = o.x; w.z = o.z; w.h = o.h; w.k = o.k; w.tempo += (Math.min(d / dt, 4) - w.tempo) * Math.min(1, dt * 8);
      const nah = !o.geht && this.naechster(w), blick = nah ? Math.atan2(nah[0] - w.x, nah[1] - w.z) : o.r; w.r = winkel(0, w.r + winkel(w.r, blick) * (1 - Math.exp(-dt * 7)));
    }
  }
  /** Die Skateboards hängen an der Wand oder rollen unter den Füßen. Wer sitzt, legt das Brett neben sich. */
  bewegeBretter(dt) {
    let laut = 0;
    for (const g of this.bretter) {
      const w = [...this.laeufer.values()].find(l => l.s === g.nr);
      if (!w) { const o = this.etage.brettort[g.nr - 1]; g.position.set(o.x - 0.08, o.y, o.z); g.quaternion.set(0.5, 0.5, -0.5, 0.5); continue; } // Rollen zeigen in den Raum
      if (w.h === SITZT) { const a = w.r + 1.2; g.position.set(w.x + Math.sin(a) * 0.75, 0, w.z + Math.cos(a) * 0.75); g.rotation.set(0, w.r + 0.3, 0); continue; }
      const kipp = klemme(winkel(g.warR ?? w.r, w.r) / Math.max(dt, 0.004) * 0.05, -0.28, 0.28); g.warR = w.r; g.kipp = (g.kipp ?? 0) + (kipp - (g.kipp ?? 0)) * Math.min(1, dt * 8);
      g.position.set(w.x, w.hoch * 0.92, w.z); g.rotation.set(w.hoch > 0.03 ? -0.3 * Math.cos(Math.min(1, w.hoch) * PI) : 0, w.r, -g.kipp, 'YXZ');
      const h = this.selbst; if (w.hoch < 0.03 && h) laut = Math.max(laut, Math.min(1, w.tempo / 7) * Math.max(0, 1 - Math.hypot(w.x - h.x, w.z - h.z) / 14));
    }
    this.ton?.rollen(laut);
  }
  // ---------------------------------------------------------------- Dinge im Raum: Licht, Klima, Fernseher, Regale, Uhr
  /** Gemeinsamer Zustand vom Server: { licht, klima, tv }. */
  dinge(d) { this.dingestand = d; this.zeigeFernseher(); this.ton?.klima(d.klima); this.schmutzig = true; }
  baueKlima(e) {
    const p = [], a = []; for (const k of e.klima) for (let i = 0; i < 70; i++) { const u = Math.random() - 0.5; p.push(k.x + (k.vx ? 0 : u * 1.15), 2.76, k.z + (k.vx ? u * 1.15 : 0)); a.push(Math.random(), k.vx, k.vz); }
    const g = new T.BufferGeometry(), m = punktstoff(1.9); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('b', new T.Float32BufferAttribute(a, 3));
    m.vertexShader = `attribute vec3 b; uniform float g, px, zeit; varying float v; void main() { float t = fract(b.x + zeit * .32); vec3 q = position + vec3(b.y, 0., b.z) * t * 1.7; q.y -= t * t * 1.5; v = .55 * sin(3.14 * t); vec4 m = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * m; gl_PointSize = g * px; }`;
    this.luft = new T.Points(g, m); this.luft.frustumCulled = false; m.uniforms.hell.value = 0; this.haus.add(this.luft);
    // Dampf und Strahl an der Kaffeemaschine
    const d = [], q = []; for (let i = 0; i < 46; i++) { d.push(e.maschine[0], e.maschine[1], e.maschine[2] + (i % 2 ? 0.2 : -0.2)); q.push(Math.random(), Math.random() * 6.3, i < 16 ? 1 : 0); }
    const n = new T.BufferGeometry(), f = punktstoff(2.4); n.setAttribute('position', new T.Float32BufferAttribute(d, 3)); n.setAttribute('b', new T.Float32BufferAttribute(q, 3));
    f.vertexShader = `attribute vec3 b; uniform float g, px, zeit; varying float v; void main() { float t = fract(b.x + zeit * (b.z > .5 ? 1.6 : .5)); vec3 q = position; if (b.z > .5) { q.y += .3 * (1. - t); v = 1.; } else { q.y += .1 + t * .75; q.x += sin(b.y + t * 5.) * .07 * t; q.z += cos(b.y * 2. + t * 4.) * .07 * t; v = .5 * sin(3.14 * t); } vec4 m = modelViewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * m; gl_PointSize = g * px; }`;
    this.dampf = new T.Points(n, f); this.dampf.visible = false; this.haus.add(this.dampf);
  }
  /** Läuft ein Video, wird der Bildschirm durchsichtig und gibt den Blick auf das Video hinter der Leinwand frei. */
  zeigeFernseher() {
    const f = this.etage?.fernseher, tv = this.dingestand.tv; if (!f) return;
    const m = f.flaeche.material, an = !!tv; f.flaeche.renderOrder = an ? -1 : 0;
    if (an) { Object.assign(m, { map: null, transparent: true, opacity: 0, blending: T.NoBlending, fog: false }); m.color.set('#000'); m.needsUpdate = true; return; }
    Object.assign(m, { map: f.schirm, transparent: false, opacity: 1, blending: T.NormalBlending, fog: true }); m.color.set('#fff'); m.needsUpdate = true;
    f.schirm.male((g, b, h) => {
      g.fillStyle = '#060608'; g.fillRect(0, 0, b, h); g.fillStyle = '#fff'; const z = 460;
      for (let i = 0; i < z; i++) { const a = i * 2.39996, r = Math.sqrt(i / z) * 150; g.globalAlpha = 0.15 + 0.6 * (1 - r / 160); g.beginPath(); g.arc(b / 2 + Math.cos(a) * r, 205 + Math.sin(a) * r, 2.2, 0, 7); g.fill(); }
      g.globalAlpha = 1; g.beginPath(); g.moveTo(b / 2 - 26, 165); g.lineTo(b / 2 - 26, 245); g.lineTo(b / 2 + 44, 205); g.fill();
      g.textAlign = 'center'; g.font = '760 50px Overpass, "Segoe UI", sans-serif'; g.fillText('Was schauen wir?', b / 2, 442); g.fillStyle = '#a0a0a5'; g.font = '520 30px Overpass, "Segoe UI", sans-serif'; g.fillText('Setz dich und drück E, um ein YouTube-Video einzuschalten', b / 2, 494);
    });
  }
  /** Buchrücken im mittleren Fach: je Monat ein Buch. */
  buecher(liste) { this.buchliste = liste; this.zeigeRegale(); this.schmutzig = true; }
  zeigeRegale() {
    for (const r of this.etage?.regale ?? []) r.bild.male((g, b, h) => {
      let x = 26; const z = this.buchliste ?? [];
      for (const [i, t] of z.slice(0, 16).entries()) {
        const w = 82; g.fillStyle = i ? '#141418' : '#f2f2f4'; g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 3; g.beginPath(); g.roundRect(x, 8, w, h - 10, 5); g.fill(); g.stroke();
        g.save(); g.translate(x + w / 2, h / 2 - 6); g.rotate(PI / 2); g.fillStyle = i ? '#fff' : '#0b0b0d'; g.font = '740 33px Overpass, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 3, h - 46); g.restore();
        g.setLineDash([2, 6]); g.strokeStyle = i ? 'rgba(255,255,255,.7)' : 'rgba(0,0,0,.6)'; for (const q of [24, h - 20]) { g.beginPath(); g.moveTo(x + 9, q); g.lineTo(x + w - 9, q); g.stroke(); } g.setLineDash([]); x += w + 7;
      }
      g.fillStyle = 'rgba(255,255,255,.85)'; g.font = '700 38px Overpass, "Segoe UI", sans-serif'; g.textAlign = 'left'; g.fillText('Berichte', x + 28, h - 34); g.setLineDash([2, 9]); g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x + 28, h - 14); g.lineTo(b - 20, h - 14); g.stroke(); g.setLineDash([]);
    });
  }
  zeigeUhr() {
    const d = new Date(), s = `${d.getHours()}:${d.getMinutes()}`; if (s === this.uhrzeit) return; this.uhrzeit = s; this.etage.stadt.uhr(d);
    this.etage.uhr.male((g, B) => {
      g.translate(B / 2, B / 2); g.fillStyle = '#0c0c0f'; g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 120, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff';
      for (let i = 0; i < 60; i++) { const a = i / 30 * PI; g.globalAlpha = i % 5 ? 0.35 : 1; g.beginPath(); g.arc(Math.sin(a) * 102, -Math.cos(a) * 102, i % 5 ? 2 : 5, 0, 7); g.fill(); } g.globalAlpha = 1; g.lineCap = 'round';
      for (const [a, l, w] of [[(d.getHours() % 12 + d.getMinutes() / 60) / 6 * PI, 58, 11], [d.getMinutes() / 30 * PI, 88, 7]]) { g.lineWidth = w; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(a) * l, -Math.cos(a) * l); g.stroke(); } g.setTransform(1, 0, 0, 1, 0, 0);
    });
  }
  /** Steht eine Innenwand zwischen Kamera und Figur? */
  blende(zu, w) {
    const k = this.kamera.position;
    for (const q of this.etage.waende) {
      let zwischen = false; const x = q.a[0];
      if (w && !this.ganz && (k.x - x) * (w.x - x) < 0) { const t = (x - w.x) / (k.x - w.x), z = w.z + (k.z - w.z) * t, y = 0.6 + (k.y - 0.6) * t; zwischen = y < q.hoch + 0.3 && z > q.a[1] - 0.4 && z < q.b[1] + 0.4; }
      q.o += ((zwischen ? 0.1 : 1) - q.o) * zu(9); q.stoffe[0].opacity = q.stoffe[2].opacity = q.o; q.stoffe[1].opacity = 0.2 + q.o * 0.8; q.stoffe[0].depthWrite = q.o > 0.5;
    }
  }
  /** Ort der nächsten Person in Sprechweite. */
  naechster(w) {
    let best = null, weit = 2.6;
    for (const [key, r] of this.raeume) { if (key === w.key || !r.p || (r.p.status === 'aus' && !this.laeufer.has(key))) continue; const o = this.ortVon(key), d = Math.hypot(o[0] - w.x, o[1] - w.z); if (d < weit) { weit = d; best = o; } }
    return best;
  }

  // ---------------------------------------------------------------- Schilder und Sprechblasen
  neuesSchild(key) {
    const d = document.createElement('button'), i = (typ, klasse) => { const e = document.createElement(typ); if (klasse) e.className = klasse; d.append(e); return e; };
    d.type = 'button'; d.className = 'schild3d';
    i('i'); const n = i('b'), t = i('span', 'rolle'), z = i('span', 'zeile');
    Object.defineProperties(d, { name: { value: n }, titel: { value: t }, zeile: { value: z } });
    d.dataset.fein = 'klein'; d.classList.add('weg'); d.weg = true;
    d.addEventListener('click', () => { this.geheZu(key); this.bild.focus({ preventScroll: true }); }); d.addEventListener('pointerenter', () => { this.unter = key; }); d.addEventListener('pointerleave', () => { this.unter = null; });
    this.schilder.append(d);
    return d;
  }
  /** Sprechblase über einer Person. */
  sage(key, text, dauer = 0) {
    if (!this.raeume.has(key) || !text) return;
    text = text.replace(/\s+/g, ' ').trim(); if (text.length > 130) text = `${text.slice(0, 127).trimEnd()}…`;
    this.blasen.get(key)?.e.remove();
    const e = document.createElement('p'); e.className = 'blase'; e.textContent = text; this.schilder.append(e);
    this.blasen.set(key, { e, breit: e.offsetWidth / 2 + 5, hoch: e.offsetHeight + 6, bis: performance.now() + (dauer || 3200 + text.length * 55) }); this.schmutzig = true;
  }
  setzeSchilder(jetzt) {
    const b = this.breite, h = this.hoehe, v = this.v ??= new T.Vector3(), liste = [];
    for (const [key, r] of this.raeume) {
      const w = this.laeufer.get(key), p = r.gruppe.position;
      if (w) v.set(w.x, w.y + 2.12, w.z); else v.set(p.x + r.sitz[0], r.plus ? 1.6 : r.zeichen.visible ? 2.78 : 2.2, p.z + r.sitz[1]);
      const weit = v.distanceTo(this.kamera.position); v.project(this.kamera);
      liste.push({ key, r, weit, x: (v.x + 1) * b / 2, y: (1 - v.y) * h / 2, vorn: v.z < 1 });
    }
    liste.sort((p, q) => p.weit - q.weit);
    const belegt = [], reden = [];
    for (const { key, r, weit, x, y, vorn } of liste) {
      const d = r.schild, blase = this.blasen.get(key), max = this.ganz ? 90 : 19;
      const fein = weit > (this.ganz ? 0 : 12) ? 'winzig' : weit > 7.5 ? 'klein' : 'voll', name = fein === 'winzig' && d.voll ? d.voll.split(' ')[0] : d.voll ?? 'Agent einstellen';
      const halb = fein === 'winzig' || r.plus ? 20 + name.length * 3.6 : klemme(24 + Math.max(name.length * 7.8 + (fein === 'voll' ? d.titel.textContent.length * 7 : 0), d.zeile.textContent.length * 6.6) / 2, 50, 165), hoch = fein === 'winzig' || r.plus ? 26 : 50;
      const k = [x - halb, y - hoch, x + halb, y], frei = !belegt.some(q => k[0] < q[2] && k[2] > q[0] && k[1] < q[3] && k[3] > q[1]);
      const weg = !vorn || weit > max || (key === this.ich && !this.ganz) || x < -30 || x > b + 30 || y < 12 || y > (this.ganz ? h + 20 : h - 130) || (!this.ganz && weit < this.sicht.d * 0.72) || r.auf < 0.6 || !frei;
      if (d.weg !== weg) { d.weg = weg; d.classList.toggle('weg', weg); d.tabIndex = weg ? -1 : 0; }
      if (!weg) {
        belegt.push(k);
        if (d.dataset.fein !== fein) d.dataset.fein = fein;
        if (d.gezeigt !== name) { d.gezeigt = name; d.name.textContent = name; }
        d.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      }
      if (blase) {
        if (jetzt > blase.bis) { blase.e.classList.add('zu'); if (jetzt > blase.bis + 350) { blase.e.remove(); this.blasen.delete(key); } }
        const rand = Math.min(blase.breit + 3, b / 2), bx = klemme(x, rand, b - rand); let q = weg ? y : y - hoch - 8;
        for (const o of reden) if (bx - blase.breit < o[2] && bx + blase.breit > o[0] && q - blase.hoch < o[3] && q > o[1]) q = o[1];
        const zeigt = vorn && weit < (this.ganz ? 90 : 26) && x > -150 && x < b + 150 && q - blase.hoch > 4;
        blase.e.hidden = !zeigt;
        if (zeigt) { reden.push([bx - blase.breit, q - blase.hoch, bx + blase.breit, q]); blase.e.style.transform = `translate(${bx.toFixed(1)}px, ${q.toFixed(1)}px) translate(-50%, -100%)`; }
      }
    }
    if (this.ganz !== this.ganzStand) { this.ganzStand = this.ganz; this.kasten.querySelector('#w-ganz')?.setAttribute('aria-pressed', this.ganz); }
    if (!this.unterwegs && this.selbst?.tempo > 1) { this.unterwegs = true; setTimeout(() => this.kasten.querySelector('.anleitung')?.classList.add('fort'), 2500); }
    if (jetzt - (this.gesucht ?? 0) < 100) return;
    this.gesucht = jetzt;
    const t = this.ganz ? null : this.sucheTun(), s = t ? `${t.id}|${t.text}|${t.zweit?.text}` : '';
    if (s !== this.tunstand) { this.tunstand = s; this.unterE = t?.id; this.tun(t); }
  }

  // ---------------------------------------------------------------- Kamera und Bedienung
  /** Rückt so weit weg, dass alle Punkte ins Bild passen. */
  passe(punkte, az, neig, rand = 0.95, oben = 0) {
    const fy = Math.tan(this.kamera.fov * Math.PI / 360), fx = fy * this.kamera.aspect, vor = new T.Vector3(-Math.sin(az) * Math.cos(neig), -Math.sin(neig), -Math.cos(az) * Math.cos(neig));
    const rechts = new T.Vector3(Math.cos(az), 0, -Math.sin(az)), hoch = new T.Vector3().crossVectors(rechts, vor), z = new T.Vector3();
    for (const p of punkte) z.add(V3(p)); z.divideScalar(punkte.length);
    let d = 20;
    for (let i = 0; i < 14; i++) {
      let x0 = 9, x1 = -9, y0 = 9, y1 = -9, noetig = 0;
      for (const p of punkte) { const q = V3(p).sub(z), t = q.dot(vor), x = q.dot(rechts), y = q.dot(hoch), n = d + t; x0 = Math.min(x0, x / n / fx); x1 = Math.max(x1, x / n / fx); y0 = Math.min(y0, y / n / fy); y1 = Math.max(y1, y / n / fy); }
      z.addScaledVector(rechts, (x0 + x1) / 2 * d * fx).addScaledVector(hoch, (y0 + y1 + oben) / 2 * d * fy);
      noetig = Math.max((x1 - x0) / 2, (y1 - y0 + Math.abs(oben)) / 2) / rand; d = klemme(d * noetig, 4, 160);
    }
    return { d, z };
  }
  /** Von oben auf alles schauen oder zurück zur Figur. */
  uebersicht(an = !this.ganz) {
    this.ganz = an; this.schmutzig = true;
    if (!an) { this.ziel.neig = 0.3; this.ziel.d = 7.2; return; }
    this.weg = []; this.ziel.az = this.sicht.az - winkel(0, this.sicht.az); this.ziel.neig = 0.86; this.passeGanz();
  }
  passeGanz() { if (this.ecken && this.breite) { const p = this.passe(this.ecken, this.ziel.az, this.ziel.neig, 0.97); this.ziel.d = p.d; this.ganzOrt = p.z; } }
  naeher(faktor) { if (this.ganz) { if (faktor < 1) this.uebersicht(false); return; } this.ziel.d = klemme(this.ziel.d * faktor, 2.6, 22); this.schmutzig = true; }
  drehe(dx, dy) { this.schwenkt = false; this.ziel.az -= dx * 0.0052; this.ziel.neig = klemme(this.ziel.neig + dy * 0.0042, 0.02, 1.35); this.schmutzig = true; }
  bedienung() {
    const b = this.bild, finger = new Map();
    let weg = 0, abstand = 0, taste = 0, blickt = 0;
    const strahl = new T.Raycaster(), wo = e => { const k = b.getBoundingClientRect(); return new T.Vector2((e.clientX - k.left) / k.width * 2 - 1, 1 - (e.clientY - k.top) / k.height * 2); };
    this.treffe = e => { strahl.setFromCamera(wo(e), this.kamera); const l = [...this.laeufer].filter(([k]) => k !== this.ich); return strahl.intersectObjects([...l.map(([, w]) => w.treffer), ...[...this.raeume].filter(([k]) => k !== this.ich && !this.laeufer.has(k)).map(([, r]) => r.treffer)], false)[0]?.object.userData.key ?? null; };
    const boden = hoch => { const p = strahl.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -hoch), new T.Vector3()); return p && Math.abs(p.x) < WEIT && p.z > NORD && p.z < this.etage.rand[3] ? p : null; };
    const klick = e => {
      const key = this.treffe(e); if (key) return this.geheZu(key);
      const s = boden(0.42), sitz = s && this.sitze.find(q => q.pc == null && Math.hypot(q.x - s.x, q.z - s.z) < 0.5);
      if (sitz) return this.laufe(...sitz.vor, { key: 'sitz', tu: () => this.setze(sitz) });
      const p = boden(0); if (p) this.laufe(p.x, p.z);
    };
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); finger.set(e.pointerId, [e.clientX, e.clientY]); if (finger.size === 1) { weg = 0; taste = e.button; } abstand = 0; });
    b.addEventListener('pointermove', e => {
      const f = finger.get(e.pointerId);
      if (!f) { if (e.pointerType === 'mouse' && e.timeStamp - blickt > 60 && this.etage) { blickt = e.timeStamp; const u = this.treffe(e); if (u !== this.unter) { this.unter = u; this.schmutzig = true; b.style.cursor = u ? 'pointer' : 'grab'; } } return; }
      const dx = e.clientX - f[0], dy = e.clientY - f[1];
      f[0] = e.clientX; f[1] = e.clientY; weg += Math.abs(dx) + Math.abs(dy);
      if (weg < 6) return;
      if (finger.size === 2) { const [p, q] = [...finger.values()], neu = Math.hypot(p[0] - q[0], p[1] - q[1]); if (abstand) this.naeher(abstand / neu); abstand = neu; }
      else { this.zieht = true; b.style.cursor = 'grabbing'; this.drehe(dx, dy); }
    });
    const los = e => { if (!finger.delete(e.pointerId)) return; abstand = 0; if (!finger.size) { this.zieht = false; b.style.cursor = 'grab'; } if (e.type === 'pointerup' && weg < 6 && !finger.size && taste === 0 && this.etage) klick(e); };
    b.addEventListener('pointerup', los); b.addEventListener('pointercancel', los);
    b.addEventListener('pointerleave', () => { this.unter = null; });
    b.addEventListener('wheel', e => { e.preventDefault(); this.naeher(Math.exp(klemme(e.deltaY, -240, 240) * 0.0011)); }, { passive: false });
    // Tasten gelten auf der ganzen Seite, nur nicht beim Schreiben und in Dialogen.
    const schreibt = e => e.target.closest?.('input, textarea, select, dialog') || document.querySelector('dialog[open]');
    addEventListener('keydown', e => {
      if (!this.an || !this.sichtbar || e.ctrlKey || e.metaKey || e.altKey || schreibt(e)) return;
      this.beruehrt = performance.now(); this.rennt = e.shiftKey; this.schmutzig = true;
      if (TASTEN[e.code]) { if (this.automat?.an) { if (!e.repeat) this.automat.lenke(TASTEN[e.code][0]); } else this.gedrueckt.add(e.code); }
      else if (e.repeat) return;
      else if (e.code === 'KeyE') this.nutze(); else if (e.code === 'KeyQ') this.nutze(true); else if (e.code === 'Space') this.springe();
      else if (/^[0-9]$/.test(e.key)) this.geste(emoteNach(e.key)); else if (e.code === 'KeyF') this.aktion('emotes');
      else if (e.key === '+') this.naeher(0.8); else if (e.key === '-') this.naeher(1.25);
      else if (e.key === 'Escape') { if (this.automat?.an) this.automat.ende(); else if (this.ganz) this.uebersicht(false); else this.ansprechen(null); }
      else return;
      e.preventDefault();
    });
    addEventListener('keyup', e => { this.gedrueckt.delete(e.code); this.rennt = e.shiftKey; });
    addEventListener('focusin', e => { if (schreibt(e)) this.gedrueckt.clear(); });
    addEventListener('blur', () => { this.gedrueckt.clear(); this.rennt = false; });
    b.addEventListener('webglcontextlost', e => { e.preventDefault(); this.verloren = true; }); b.addEventListener('webglcontextrestored', () => { this.verloren = false; this.r.shadowMap.needsUpdate = true; this.schmutzig = true; });
  }

  // ---------------------------------------------------------------- Bild
  stoffe() { return [this.punkte, this.feinpunkte, this.etage?.welle, this.etage?.led, this.etage?.stadt.auto, this.luft?.material, this.dampf?.material].filter(Boolean); }
  groesse() {
    const b = this.kasten.clientWidth, h = this.kasten.clientHeight;
    this.sichtbar = !!(b && h);
    if (!this.sichtbar) return;
    this.breite = b; this.hoehe = h;
    this.feinste = Math.min(devicePixelRatio || 1, 2); this.feinheit ??= this.feinste;
    this.r.setPixelRatio(this.feinheit); this.r.setSize(b, h, false);
    for (const p of this.stoffe()) p.uniforms.px.value = this.feinheit;
    this.kamera.aspect = b / h; this.kamera.fov = b < h * 0.95 ? 58 : 46; this.kamera.updateProjectionMatrix();
    if (this.ganz) this.passeGanz();
    this.schmutzig = true;
  }
  starte() { if (this.an) return; this.an = true; this.letzte = performance.now(); this.gemeldet = ''; this.groesse(); requestAnimationFrame(this.schleife); }
  halte() { this.an = false; this.gedrueckt.clear(); this.stick = [0, 0]; }
  /** Übersetzt die Farbprogramme nebenher, damit das erste Bild die Seite nicht anhält. */
  /** Übersetzt die Zeichenprogramme vorab. Die eigene Abfrage statt compileAsync verträgt es, wenn dabei ein Raum neu gebaut wird. */
  async bereite() {
    this.groesse(); this.r.compile(this.szene, this.kamera);
    for (const ende = performance.now() + 6000; performance.now() < ende && !this.r.info.programs.every(p => p.isReady());) await new Promise(f => setTimeout(f, 20));
  }
  schleife(jetzt) {
    if (!this.an) return;
    requestAnimationFrame(this.schleife);
    this.messe((jetzt - (this.takt ?? jetzt)) / 1000); this.takt = jetzt;
    if (this.verloren || !this.sichtbar || !this.personen || (this.ruhig && !this.schmutzig && !this.blasen.size)) { this.letzte = jetzt; return; }
    // Höchstens gut 60 Bilder je Sekunde, halb so viele, solange jemand in einem anderen Fenster arbeitet.
    if (jetzt - this.letzte < (document.hasFocus() || jetzt - this.beruehrt < 2000 ? 12 : 30)) return;
    const dt = Math.min(0.25, (jetzt - this.letzte) / 1000);
    this.letzte = jetzt; this.schmutzig = false;
    if (!this.ruhig) this.zeit += dt;
    const uhr = performance.now(), rege = this.gehe(dt);
    this.spaziere(Date.now()); for (const w of this.laeufer.values()) bewegeFigur(w, dt, uhr, this); this.bewegeBretter(dt); this.zeigeUhr();
    this.bewege(this.ruhig ? 9 : dt, dt);
    if (this.ruhig && (rege || this.laeufer.size > 1)) this.schmutzig = true;
    this.r.render(this.szene, this.kamera); this.nachBild?.();
    this.setzeSchilder(uhr); this.meldeOrt(uhr);
    if (!this.gezeigt) { this.gezeigt = true; setTimeout(() => { this.ganzDa = true; }, 2500); this.kasten.classList.remove('laedt'); }
  }
  /** Schafft der Rechner es nicht flüssig, wird das Bild etwas gröber gerechnet, und wieder feiner, sobald Luft ist. */
  messe(s) {
    if (!(s > 0) || s > 0.25 || this.ruhig || !this.gezeigt) return;
    this.takte.push(s);
    if (this.takte.length < 80) return;
    const mittel = this.takte.sort((a, b) => a - b)[48]; this.takte = [];
    this.bildrate = Math.round(1 / mittel);
    let fein = this.feinheit;
    if (mittel > 0.024) { this.gut = 0; fein = Math.max(0.75, fein * 0.8); if (this.erhoeht) { this.geduld = Math.min(64, this.geduld * 2); this.erhoeht = false; } }
    else if (mittel < 0.0185 && fein < this.feinste && ++this.gut >= this.geduld) { this.gut = 0; this.erhoeht = true; fein = Math.min(this.feinste, fein / 0.8); }
    if (fein === this.feinheit) return;
    this.feinheit = fein; this.r.setPixelRatio(fein); this.schmutzig = true;
    for (const p of this.stoffe()) p.uniforms.px.value = Math.max(1, fein);
  }
  bewege(dt, echt) {
    const zu = k => 1 - Math.exp(-dt * k), t = this.zeit, s = this.sicht, z = this.ziel, e = this.etage, w = this.selbst;
    if (this.ganz) z.z.copy(this.ganzOrt); else if (this.automat.an) z.z.set(e.automat[0] - 0.9, 1.35, e.automat[1]); else if (w) z.z.set(w.x, 1.42 + w.y + w.hoch * 0.4, w.z);
    // Der Blickpunkt folgt dicht, damit die Figur beim Rennen im Bild bleibt; nach einem Wechsel gleitet er.
    if (this.ganz !== this.warGanz) { this.warGanz = this.ganz; this.gleitet = 1; } this.gleitet = Math.max(0, (this.gleitet ?? 1) - echt / 1.3);
    const folge = zu(3 + 11 * (1 - this.gleitet)), dreh = zu(this.zieht ? 22 : this.schwenkt ? 2.8 : 7); if (Math.abs(z.az - s.az) < 0.01) this.schwenkt = false;
    s.z.lerp(z.z, folge); s.az += (z.az - s.az) * dreh; s.neig += ((this.automat.an ? 0.12 : z.neig) - s.neig) * dreh; s.d += ((this.automat.an ? 1.75 : z.d) - s.d) * zu(5);
    const az = s.az = this.automat.an ? s.az + winkel(s.az, PI / 2) * zu(6) : s.az, ne = s.neig;
    if (this.automat.an) z.az = az;
    this.kamera.position.set(s.z.x + Math.sin(az) * Math.cos(ne) * s.d, Math.max(0.35, s.z.y + Math.sin(ne) * s.d), s.z.z + Math.cos(az) * Math.cos(ne) * s.d);
    this.kamera.lookAt(s.z); this.kamera.updateMatrixWorld();
    this.szene.fog.near = s.d + 22; this.szene.fog.far = s.d + 95;
    // Licht: hell oder gedimmt, für alle gleich
    const heiter = this.dingestand.licht ? 1 : 0; if (this.heiter !== heiter) { this.heiter = Math.abs(heiter - this.heiter) < 0.01 ? heiter : this.heiter + (heiter - this.heiter) * zu(5); const h = this.heiter; this.himmel.intensity = 0.42 + 1.33 * h; this.sonne.intensity = 0.25 + 2.25 * h; this.kante.intensity = 0.7 + h; }
    this.blende(zu, w); this.luft.material.uniforms.zeit.value = t; const luft = this.luft.material.uniforms.hell; luft.value += ((this.dingestand.klima ? 1 : 0) - luft.value) * zu(3); this.luft.visible = luft.value > 0.01; this.dampf.visible = !!this.braut; this.dampf.material.uniforms.zeit.value = t; e.stadt.auto.uniforms.zeit.value = t;
    if (w) w.gruppe.visible = !(this.automat.an) && s.d > 1.2;
    e.welle.uniforms.zeit.value = t; e.led.uniforms.hell.value = this.notaus ? 0.2 : 0.75 + 0.25 * Math.sin(t * 7) * Math.sin(t * 2.3);
    this.leuchtfeuer.material.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.6)) ** 6;
    this.marke.material.opacity = this.weg.length ? 0.6 + 0.3 * Math.sin(t * 8) : Math.max(0, this.marke.material.opacity - echt * 3);

    let i = 0;
    for (const r of this.raeume.values()) {
      if (r.auf < 1) { r.auf = Math.min(1, r.auf + dt / (0.75 + i * 0.05)); r.gruppe.scale.y = Math.max(0.001, sanft(r.auf)); this.r.shadowMap.needsUpdate = true; }
      i++;
      if (!r.neu && r.gruppe.position.distanceToSquared(r.ziel) > 1e-5) { r.gruppe.position.lerp(r.ziel, zu(5)); this.r.shadowMap.needsUpdate = true; }
      r.neu = false;
      if (r.plus) { r.plus.position.y = 0.95 + Math.sin(t * 1.4) * 0.05; const g = this.unter === 'neu' ? 1.4 : 1.15; r.plus.scale.setScalar(r.plus.scale.x + (g - r.plus.scale.x) * zu(8)); continue; }
      this.bewegeRaum(r, t, zu, w);
    }
    for (const b of this.boegen.values()) { b.t = (b.t + dt * 0.34) % 1; const k = sanft(b.t); b.kurve.getPoint(k, b.licht.position); b.licht.material.opacity = Math.sin(Math.PI * b.t) ** 0.6; }
    this.pulse = this.pulse.filter(p => {
      p.t += dt / 1.25;
      if (p.t >= 1.12) { this.szene.remove(p.licht, ...p.schweif); for (const l of [p.licht, ...p.schweif]) l.material.dispose(); return false; }
      p.kurve.getPoint(sanft(Math.min(1, p.t)), p.licht.position); p.licht.material.opacity = klemme((1.12 - p.t) * 8, 0, 1);
      p.schweif.forEach((l, j) => { p.kurve.getPoint(sanft(klemme(p.t - 0.028 * (j + 1), 0, 1)), l.position); l.material.opacity = 0.6 - j * 0.13; });
      return true;
    });
  }
  /** Verdeckt die Rückwand dieses Platzes gerade die eigene Figur? */
  verdeckt(r, w) {
    if (this.ganz || !w) return false;
    const k = this.kamera.position, wz = r.gruppe.position.z - LEITUNG[1] / 2 * (r.p.art === 'leitung') - AGENT[1] / 2 * (r.p.art === 'agent');
    if ((k.z - wz) * (w.z - wz) >= 0 || k.z < wz) return false;
    const q = (wz - w.z) / (k.z - w.z), x = w.x + (k.x - w.x) * q, y = 0.3 + (k.y - 0.3) * q;
    return y < TRENNWAND + 0.3 && Math.abs(x - r.gruppe.position.x) < r.trennBreit / 2 + 0.4;
  }
  bewegeRaum(r, t, zu, w) {
    const f = r.figur, q = t + r.phase, unter = this.unter === r.p.key || this.unterE === r.p.key, gewaehlt = this.auswahl === r.p.key;
    r.hell += (Math.min(1.12, r.zielHell + (unter ? 0.18 : 0)) - r.hell) * zu(3.2);
    r.stoff.color.setScalar(0.42 + r.hell * 0.58); r.figurstoff.color.setScalar(0.4 + r.hell * 0.6); r.linien.color.setScalar(0.45 + r.hell * 0.65);
    if (r.wand) r.wand.material.opacity = 0.3 + r.hell * 0.7;
    if (r.trenn) { const o = r.trenn.material.opacity += ((this.verdeckt(r, w) ? 0.12 : 1) - r.trenn.material.opacity) * zu(9); r.wand && (r.wand.material.opacity = (0.3 + r.hell * 0.7) * o); r.kante.opacity = 0.15 + o * 0.85; r.kante.color.copy(r.linien.color); r.trenn.material.color.setScalar(0.35 + r.hell * 0.65).multiply(r.trennfarbe ??= new T.Color('#24242a')); }
    const vor = r.trenn ? r.trenn.material.opacity : 1;
    if (r.kegel) { r.kegel.material.opacity = vor * klemme((r.hell - 0.45) * 1.7, 0.04, 1); r.fleck.material.opacity = klemme((r.hell - 0.42) * 0.42, 0.01, 0.3); }
    if (r.stehlicht) r.stehlicht.material.opacity = klemme(r.hell - 0.42, 0, 1) * 0.75;
    r.schein.material.opacity += (r.zielSchein * (1 + 0.08 * Math.sin(q * 5)) - r.schein.material.opacity) * zu(4);
    r.rand.material.opacity += ((gewaehlt ? 1 : unter ? 0.7 : 0) - r.rand.material.opacity) * zu(9);
    const da = !((r.p.art === 'chef' && r.p.status === 'aus') || this.laeufer.has(r.p.key)); // wer herumläuft oder weg ist, sitzt nicht am Tisch
    if (f.gruppe.visible !== da) { f.gruppe.visible = da; this.r.shadowMap.needsUpdate = true; }
    if (!da) { r.zeichen.material.opacity = 0; if (r.tafeln) this.bewegeTafeln(r, q, zu); return; }
    // Wer angesprochen werden kann, schaut auf. Auch wer gerade döst.
    const px = r.gruppe.position.x + r.sitz[0], pz = r.gruppe.position.z + r.sitz[1]; let nah = null, weit = r.p.status === 'aus' ? 0 : 3.4;
    for (const l of this.laeufer.values()) { const d = Math.hypot(l.x - px, l.z - pz); if (d < weit) { weit = d; nah = l; } }
    const k = f.kopf, doest = r.schlaeft && !nah && !this.laeufer.has(r.p.key), wach = r.tippt && !nah, aus = r.p.status === 'aus';
    f.zu.visible = doest; f.augen.visible = !doest;
    const blick = nah ? klemme(winkel(0.16, Math.atan2(nah.x - px, nah.z - pz)), -1.1, 1.1) : 0;
    const nickX = nah ? -0.1 : doest ? 0.3 + Math.sin(q * 0.9) * 0.05 : wach ? 0.06 + Math.sin(q * 1.3) * 0.035 : -0.08 + (aus ? 0 : Math.sin(q * 0.8) * 0.02);
    const nickY = nah ? blick : doest ? 0 : wach ? 0.16 + Math.max(-0.2, Math.sin(q * 0.42)) * 0.24 : aus ? 0 : Math.sin(q * 0.37) * 0.14, nickZ = doest ? 0.1 : Math.sin(q * 0.55) * 0.02;
    const m = zu(6); k.rotation.x += (nickX - k.rotation.x) * m; k.rotation.y += (nickY - k.rotation.y) * m; k.rotation.z += (nickZ - k.rotation.z) * m;
    f.gruppe.scale.y = f.gruppe.scale.x * (1 + Math.sin(q * 1.7) * 0.006);
    f.links.rotation.x = wach ? -0.03 + Math.sin(q * 21) * 0.05 : 0; f.rechts.rotation.x = wach ? -0.03 + Math.sin(q * 24.5 + 1) * 0.05 : 0;
    f.augen.scale.y = q % 4.7 > 4.58 ? 0.12 : 1;
    if (r.tippt) r.code.offset.y = (r.code.offset.y - 0.0016 - 0.0012 * Math.sin(q * 2)) % 1;
    if (r.zeichen.visible) { r.zeichen.position.y = r.zeichenY + Math.sin(q * 1.9) * 0.045; r.zeichen.material.opacity = vor * (doest ? 0.45 + 0.35 * Math.sin(q * 1.4) : r.schlaeft ? 0 : 1); }
    if (r.tafeln) this.bewegeTafeln(r, q, zu);
  }
  bewegeTafeln(r, q, zu) { r.tafeln.forEach((m, j) => { m.material.opacity += ((m.zeigt ? 1 : 0) - m.material.opacity) * zu(5); if (!m.zeigt && m.material.opacity < 0.02) m.visible = false; m.position.y += (2.6 + Math.sin(q * 1.1 + j) * 0.03 - m.position.y) * zu(6); }); }
}
const emoteNach = taste => EMOTES.find(e => e.taste === taste)?.h;
const V3 = p => new T.Vector3(...p);
/** Gibt den Speicher der Grafikkarte wieder frei. */
function leere(gruppe, behalten = []) {
  gruppe.traverse(o => {
    if (o === gruppe && !o.isMesh) return;
    if (!o.isSprite) o.geometry?.dispose();
    if (o.material && !behalten.includes(o.material) && !(o.material instanceof T.LineBasicMaterial && o.material.vertexColors)) o.material.dispose();
  });
  gruppe.clear();
}
