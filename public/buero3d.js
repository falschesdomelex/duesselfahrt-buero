// Das Büro in 3D: ein Haus aus Terrassen. Oben die Chefs, darunter der Teamleiter, darunter ein Raum je Agent.
// Die Szene bekommt nur den Zustand gesagt und meldet, worauf geklickt wurde.
import * as T from './three.module.min.js';
import { Bauer, FARBEN, deko, figur3d, lage, leinwand, leuchte, monitor, pflanze, punktstoff, regal, skyline, stuhl, tastatur, tisch, vorrat, wandbild, wolke } from './bauteile3d.js';

const H = 2.6, BREIT = 4.6, TIEF = 4.1, { GRUND, WAND, STAHL, HELL } = FARBEN;
const HELLIGKEIT = { arbeitet: 1, fertig: 0.95, fehler: 0.85, wartet: 0.5, aus: 0.42, da: 0.95 };
const klemme = (w, a, b) => Math.min(b, Math.max(a, w));
const sanft = t => t * t * (3 - 2 * t);

export class Buero3D {
  /** Wirft einen Fehler, wenn der Browser kein 3D kann. */
  constructor(kasten, { waehle, ruhig = false }) {
    this.kasten = kasten; kasten.szene = this; this.waehle = waehle; this.ruhig = ruhig;
    this.bild = kasten.querySelector('canvas'); this.schilder = kasten.querySelector('.schilder');
    this.r = new T.WebGLRenderer({ canvas: this.bild, antialias: true, powerPreference: 'high-performance' });
    this.r.setClearColor('#08080a');
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap; this.r.shadowMap.autoUpdate = false;
    this.szene = new T.Scene(); this.szene.fog = new T.Fog('#08080a', 48, 96);
    this.kamera = new T.PerspectiveCamera(27, 1, 0.5, 260);
    this.raeume = new Map(); this.boegen = new Map(); this.pulse = []; this.zeit = 0; this.an = false; this.schmutzig = true;
    this.linien = new T.LineBasicMaterial({ vertexColors: true });
    this.punkte = punktstoff(2.1); this.feinpunkte = punktstoff(1.7);
    this.licht();
    this.haus = new T.Group(); this.umgebung = new T.Group(); this.szene.add(this.haus, this.umgebung);
    this.sicht = { az: -0.95, neig: 0.75, d: 70, z: new T.Vector3(0, -2, 0) };
    this.ziel = { az: -0.3, neig: 0.47, d: 40, z: new T.Vector3(0, -3, 0) };
    this.maus = [0, 0]; this.fokus = null; this.frei = false; this.takte = []; this.gut = 0; this.geduld = 5; this.beruehrt = -1e9;
    for (const art of ['pointermove', 'pointerdown', 'wheel', 'keydown']) kasten.addEventListener(art, () => { this.beruehrt = performance.now(); }, { passive: true });
    this.bedienung();
    this.beobachter = new ResizeObserver(() => this.groesse());
    this.beobachter.observe(kasten);
    this.schleife = this.schleife.bind(this);
  }

  licht() {
    this.szene.add(new T.HemisphereLight('#ffffff', '#4a4a54', 1.6));
    const s = this.sonne = new T.DirectionalLight('#ffffff', 2.7);
    s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03; s.shadow.radius = 3;
    const kante = new T.DirectionalLight('#ffffff', 2.1);
    kante.position.set(9, 7, -14);
    this.szene.add(s, s.target, kante);
  }

  // ---------------------------------------------------------------- Zustand
  /** personen: [{ key, art: 'chef'|'leitung'|'agent', rolle, aussehen, status, name, titel, zeile, sitzungen }] */
  stand({ personen, notaus = false, auswahl = null, karten = [] }) {
    this.personen = personen; this.notaus = notaus; this.auswahl = auswahl; this.karten = karten;
    const n = personen.filter(p => p.art === 'agent').length + 1, breite = this.kasten.clientWidth || this.breite || 1200, aspekt = breite / (this.kasten.clientHeight || this.hoehe || 800);
    // Schmal: zwei Räume nebeneinander. Breit: so viele, dass das Haus ins Bild passt.
    const reihe = aspekt < 0.95 ? (n > 14 ? 3 : 2) : klemme(Math.ceil(Math.sqrt(n * aspekt * 0.8)), 4, 9);
    const spalten = Math.min(reihe, Math.max(aspekt < 0.95 ? 2 : 4, n));
    const plan = JSON.stringify([spalten, n, personen.map(p => p.key)]);
    if (plan !== this.plan) { this.plan = plan; this.baueHaus(spalten, n); }
    const da = new Set(['neu']);
    let i = 0;
    for (const p of personen) {
      da.add(p.key);
      const bauart = JSON.stringify([p.aussehen, p.rolle, p.art === 'agent' ? 0 : spalten]);
      let raum = this.raeume.get(p.key);
      if (raum && raum.bauart !== bauart) { this.entferne(p.key); raum = null; }
      if (!raum) { raum = this.neuerRaum(p); raum.bauart = bauart; this.raeume.set(p.key, raum); }
      raum.p = p;
      raum.ziel.copy(p.art === 'agent' ? this.platz(i++) : p.art === 'leitung' ? this.ortLeitung : this.ortChef[p.rolle === 'inhaber' ? 0 : 1]);
      if (raum.neu) raum.gruppe.position.copy(raum.ziel);
      this.zeigeStatus(raum);
    }
    if (!this.raeume.has('neu')) this.raeume.set('neu', this.freierRaum());
    const frei = this.raeume.get('neu');
    frei.ziel.copy(this.platz(i)); if (frei.neu) frei.gruppe.position.copy(frei.ziel);
    for (const k of [...this.raeume.keys()]) if (!da.has(k)) this.entferne(k);
    this.zeigeKarten(karten);
    this.zeigeBoegen();
    if (!this.frei) this.uebersicht(this.fokus);
    this.r.shadowMap.needsUpdate = true; this.schmutzig = true;
  }

  platz(i) { const r = Math.floor(i / this.spalten), n = this.anzahl, inReihe = Math.min(this.spalten, n - r * this.spalten); return new T.Vector3((i - r * this.spalten - (inReihe - 1) / 2) * BREIT, -H * (2 + r), this.zAgent + r * TIEF); }

  // ---------------------------------------------------------------- Haus
  baueHaus(spalten, n) {
    this.spalten = spalten; this.anzahl = n;
    const schmal = this.schmal = spalten < 4, w = spalten * BREIT, cb = this.chefBreit = schmal ? w / 2 : 7.4, oben = cb * 2, ct = 4.8, lt = 4.3;
    const reihen = Math.ceil(n / spalten), boden = this.boden = -H * (1 + reihen) - 0.3;
    this.ortChef = [new T.Vector3(-cb / 2, 0, 0), new T.Vector3(cb / 2, 0, 0)];
    this.ortLeitung = new T.Vector3(0, -H, (ct + lt) / 2);
    this.zAgent = ct / 2 + lt + TIEF / 2; this.oben = oben; this.ct = ct; this.lt = lt;
    leere(this.haus); leere(this.umgebung, [this.feinpunkte]);
    const stoff = new T.MeshLambertMaterial({ vertexColors: true }), b = new Bauer(), punkte = [];
    const stufe = (breite, y, z, tiefe) => b.kasten(breite, y - boden, tiefe, WAND, 0, boden, z, 0.5);
    stufe(oben, -0.02, 0, ct); stufe(oben, -H - 0.02, this.ortLeitung.z, lt);
    for (let r = 0; r < reihen; r++) {
      const inReihe = Math.min(spalten, n - r * spalten), br = inReihe * BREIT, y = -H * (2 + r), z = this.zAgent + r * TIEF, darueber = r ? Math.min(spalten, n) * BREIT : oben;
      stufe(br, y - 0.02, z, TIEF);
      // Rückwand, soweit sie über die Terrasse darüber hinausragt
      if (br > darueber) for (const s of [-1, 1]) { const x = (br + darueber) / 4 * s; b.kasten((br - darueber) / 2, H, 0.1, WAND, x, y, z - TIEF / 2 + 0.05, 0.5); }
    }
    // Neben dem Teamleiter: Sitzecke und Werkstatt
    if (!schmal) {
      const y = -H, z = this.ortLeitung.z, lx = -oben / 2 + 1.9, sx = oben / 2 - 1.75;
      b.kasten(2.3, 0.3, 0.82, '#2b2b31', lx, y + 0.08, z - 1.35, 0.55).kasten(2.3, 0.42, 0.2, '#303037', lx, y + 0.38, z - 1.68, 0.55);
      for (const s of [-1, 1]) b.kasten(0.2, 0.5, 0.82, '#303037', lx + s * 1.18, y + 0.08, z - 1.35, 0.55);
      b.teil(new T.CylinderGeometry(0.55, 0.55, 0.05, 30), '#34343b', lage(lx, y + 0.42, z + 0.05), 0.8).kasten(0.08, 0.4, 0.08, STAHL, lx, y, z + 0.05, 0);
      deko(b, 'pflanze', lx + 0.12, y + 0.445, z); deko(b, 'tasse', lx - 0.22, y + 0.445, z + 0.15);
      pflanze(b, -oben / 2 + 0.45, y, z + 1.4, 1, 5);
      this.leds = [];
      for (let i = 0; i < 3; i++) {
        const x = sx + (i - 1) * 0.92;
        b.kasten(0.8, 1.72, 0.75, '#131317', x, y, z - 1.5, 0.7);
        for (let j = 0; j < 8; j++) { b.kasten(0.68, 0.14, 0.02, '#232329', x, y + 0.14 + j * 0.19, z - 1.115, 0.25); for (let k = 0; k < 4; k++) punkte.push([x - 0.24 + k * 0.09, y + 0.21 + j * 0.19, z - 1.09, 0.25 + ((i * 7 + j * 3 + k) % 5) * 0.16]); }
      }
      pflanze(b, oben / 2 - 0.45, y, z + 1.4, 1.05, 8);
    }
    this.haus.add(b.netz(stoff), b.linien(this.linien), wolke(punkte.length ? punkte : [[0, 0, 0, 0]], this.ledstoff = punktstoff(2.6)));

    // Stadt im Rücken, Meer aus Punkten zu Füßen
    const st = skyline(boden - 0.2), stadt = st.b.netz(new T.MeshLambertMaterial({ vertexColors: true }), false);
    this.umgebung.add(stadt, st.b.linien(this.linien), wolke(st.fenster, this.feinpunkte));
    this.leuchtfeuer = leuchte(vorrat().schein, 2.4); this.leuchtfeuer.position.set(...st.spitze); this.umgebung.add(this.leuchtfeuer);
    const meer = [], tiefe = this.zAgent + reihen * TIEF;
    for (let i = 0; i < 74; i++) for (let j = 0; j < 128; j++) {
      const x = (j - 63.5) * 0.92 + (i % 2) * 0.46, z = -11 + i * 0.86, inHaus = Math.abs(x) < w / 2 + 0.6 && z > -ct / 2 - 0.4 && z < tiefe - TIEF / 2 + 0.6;
      const fern = Math.hypot(x / 56, (z - tiefe / 2) / 44);
      if (!inHaus && fern < 1) meer.push([x, boden - 0.75, z, 0.75 * (1 - fern) ** 1.2]);
    }
    this.welle = punktstoff(2, true);
    this.umgebung.add(wolke(meer, this.welle));

    const mitte = new T.Vector3(0, boden / 2, tiefe / 2 - 2), weit = Math.max(w, oben) / 2 + 8, s = this.sonne;
    s.position.set(mitte.x - 9, mitte.y + 22, mitte.z + 15); s.target.position.copy(mitte);
    Object.assign(s.shadow.camera, { left: -weit, right: weit, top: weit * 0.9, bottom: -weit * 0.9, near: 1, far: 70 }); s.shadow.camera.updateProjectionMatrix();
    this.ecken = [[-oben / 2, 2.4, -ct / 2], [oben / 2, 2.4, -ct / 2], [-oben / 2, 0, ct / 2], [oben / 2, 0, ct / 2]];
    for (let r = 0; r < reihen; r++) { const br = Math.min(spalten, n - r * spalten) * BREIT / 2, y = -H * (2 + r), z = this.zAgent + r * TIEF; for (const q of [-1, 1]) this.ecken.push([q * br, y + H, z - TIEF / 2], [q * br, y - 0.75, z + TIEF / 2]); }
  }

  // ---------------------------------------------------------------- Räume
  neuerRaum(p) {
    const gruppe = new T.Group(), b = new Bauer(), stoff = new T.MeshLambertMaterial({ vertexColors: true }), figurstoff = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    const raum = { gruppe, stoff, figurstoff, hell: 0.2, ziel: new T.Vector3(), neu: true, phase: Math.random() * 9, weg: [], auf: this.ruhig ? 1 : 0 };
    const bau = p.art === 'agent' ? this.agentRaum(b, p, raum) : p.art === 'leitung' ? this.leitungRaum(b, p, raum) : this.chefRaum(b, p, raum);
    const linien = raum.linien = new T.LineBasicMaterial({ vertexColors: true });
    gruppe.add(b.netz(stoff), b.linien(linien));
    // Figur
    const f = raum.figur = figur3d(p.aussehen, figurstoff);
    f.gruppe.position.set(bau.figur[0], 0, bau.figur[1]); f.gruppe.rotation.y = bau.dreh ?? 0.16; f.gruppe.scale.setScalar(bau.gross ?? 1.12);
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
    raum.zeichen = leuchte(v.haken, 0.62, { addiert: false }); raum.zeichen.position.set(bau.figur[0] + 0.42, 2.28 * (bau.gross ?? 1.12) / 1.12, bau.figur[1] + 0.15);
    raum.zeichenY = raum.zeichen.position.y;
    gruppe.add(raum.zeichen);
    // Rand, der bei Auswahl leuchtet, und die Fläche zum Anklicken
    const [br, ti] = bau.masz, y = 0.03;
    raum.rand = new T.LineLoop(new T.BufferGeometry().setFromPoints([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => new T.Vector3(x * (br / 2 - 0.05), y, z * (ti / 2 - 0.05)))), new T.LineBasicMaterial({ color: '#fff', transparent: true, opacity: 0 }));
    raum.treffer = new T.Mesh(new T.BoxGeometry(br - 0.05, 2, ti), new T.MeshBasicMaterial({ visible: false })); raum.treffer.position.y = 1; raum.treffer.userData.key = p.key;
    raum.masz = bau.masz; raum.kopfort = new T.Vector3(bau.figur[0], 1.35, bau.figur[1] + 0.4); raum.zurueck = (bau.dreh ?? 0.16);
    gruppe.add(raum.rand, raum.treffer);
    raum.schild = this.neuesSchild(p.key);
    this.szene.add(gruppe);
    return raum;
  }
  wandlampe(b, x, z, wandZ, hoch = 1.86) {
    b.kasten(0.045, 0.045, z - wandZ, STAHL, x, hoch, (z + wandZ) / 2, 0.6).teil(new T.ConeGeometry(0.2, 0.17, 22, 1, true), '#e9e9ec', lage(x, hoch - 0.05, z), 0).teil(new T.ConeGeometry(0.19, 0.16, 22), '#ffffff', lage(x, hoch - 0.055, z));
    return [x, hoch - 0.13, z];
  }
  agentRaum(b, p, raum) {
    const w = BREIT, t = TIEF, saat = Number(p.key.slice(1)) || 1;
    b.kasten(w, 0.03, t, GRUND, 0, -0.03, 0, 0.55);
    b.strich(0.75, [-w / 2, 0, t / 2], [w / 2, 0, t / 2]);
    // Glaswände nur aus Linien
    for (const s of [-1, 1]) b.strich(0.5, [s * w / 2, 0, t / 2], [s * w / 2, 0.55, t / 2], [s * w / 2, 1.72, -t / 2 + 0.5], [s * w / 2, 1.72, -t / 2]);
    stuhl(b, -0.72, -0.55); tisch(b, 0.05, 0.18, 3.1, 0.98); tastatur(b, -0.66, 0.76, 0.3); deko(b, p.aussehen.deko, 0.16, 0.76, 0.42);
    const schirm = monitor(b, 0.98, 0.76, 0.08, 1.12, -0.16);
    pflanze(b, 1.86, 0, -1.45, 0.95, saat); b.kasten(0.95, 0.62, 0.42, '#202025', -1.72, 0, -1.72, 0.5).kasten(0.85, 0.012, 0.012, '#8a8a90', -1.72, 0.3, -1.5, 0);
    deko(b, 'buecher', -1.8, 0.62, -1.72);
    const wand = wandbild(p.rolle, saat, 1.25); wand.position.set(0.72, 1.24, -t / 2 + 0.03); raum.gruppe.add(wand); raum.wand = wand;
    return { figur: [-0.72, -0.42], schirm, lampe: this.wandlampe(b, -0.72, -1.4, -t / 2), masz: [w, t] };
  }
  chefRaum(b, p, raum) {
    const w = this.chefBreit, t = this.ct, h = 2.55, inhaber = p.rolle === 'inhaber', eng = w < 6, z0 = -t / 2 + 0.06, punkte = [];
    b.kasten(w, 0.03, t, GRUND, 0, -0.03, 0, 0.6).strich(0.9, [-w / 2, 0, t / 2], [w / 2, 0, t / 2]);
    // Fensterfront
    b.kasten(w, 0.4, 0.12, WAND, 0, 0, z0, 0.6).kasten(w, 0.09, 0.14, '#2b2b31', 0, h, z0, 0.8);
    const felder = eng ? 3 : 5;
    for (let i = 0; i <= felder; i++) b.kasten(0.06, h - 0.4, 0.09, '#2b2b31', -w / 2 + 0.03 + (w - 0.06) / felder * i, 0.4, z0, 0.7);
    const glas = new T.Mesh(new T.PlaneGeometry(w, h - 0.4), new T.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.035, depthWrite: false })); glas.position.set(0, 0.4 + (h - 0.4) / 2, z0); raum.gruppe.add(glas);
    for (const s of [-1, 1]) b.strich(0.6, [s * w / 2, 0, t / 2], [s * w / 2, 0.55, t / 2], [s * w / 2, h, -t / 2 + 0.7], [s * w / 2, h, -t / 2]);
    // Teppich aus Punkten
    for (let i = 0; i < 4; i++) { const r = (eng ? 1.55 : 2.15) - i * 0.3, n = Math.round(r * 46); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; punkte.push([Math.cos(a) * r * 1.25, 0.012, 0.35 + Math.sin(a) * r * 0.78, 0.55 - i * 0.09]); } }
    raum.gruppe.add(wolke(punkte, this.feinpunkte));
    const x = eng ? -0.55 : -0.7, tb = eng ? 3 : 3.9;
    stuhl(b, x, -0.62, 1.2); tisch(b, eng ? 0.15 : 0.2, 0.22, tb, 1.12); tastatur(b, x + 0.06, 0.76, 0.36); deko(b, p.aussehen.deko, eng ? 0.32 : 0.36, 0.76, 0.5);
    const schirm = monitor(b, eng ? 0.98 : 1.25, 0.76, 0.1, eng ? 1.05 : 1.3, -0.17);
    if (!eng) {
      if (inhaber) regal(b, -w / 2 + 1, z0 + 0.36, 11); else { b.kasten(1.6, 0.55, 0.45, '#202025', -w / 2 + 1.15, 0, z0 + 0.42, 0.55); deko(b, 'buecher', -w / 2 + 0.8, 0.55, z0 + 0.42); deko(b, 'kaktus', -w / 2 + 1.5, 0.55, z0 + 0.42); pflanze(b, -w / 2 + 0.55, 0, 1.55, 1.15, 23); }
      // Stehlampe und Sessel
      const lx = w / 2 - 0.65; b.kasten(0.035, 1.6, 0.035, STAHL, lx, 0, -1.15, 0.5).teil(new T.CylinderGeometry(0.2, 0.2, 0.03, 20), STAHL, lage(lx, 0.02, -1.15)).teil(new T.CylinderGeometry(0.19, 0.29, 0.36, 24, 1, true), '#f4f4f6', lage(lx, 1.72, -1.15)).teil(new T.CylinderGeometry(0.185, 0.285, 0.35, 24), '#ffffff', lage(lx, 1.72, -1.15));
      raum.stehlicht = leuchte(vorrat().schein, 3.2); raum.stehlicht.position.set(lx, 1.7, -1.1); raum.gruppe.add(raum.stehlicht);
      const sx = w / 2 - 1.05; b.kasten(0.95, 0.32, 0.85, '#2b2b31', sx, 0.08, 0.75, 0.55, { ry: -0.5 }).kasten(0.95, 0.5, 0.18, '#303037', sx + 0.17, 0.4, 0.42, 0.55, { ry: -0.5 });
    }
    pflanze(b, w / 2 - (eng ? 0.45 : 1.5), 0, z0 + 0.6, eng ? 0.9 : 1.2, inhaber ? 31 : 32);
    // Schwebende Tafeln: die Claude-Sitzungen, die gerade auf dem PC dieses Chefs laufen
    raum.tafeln = [0, 1, 2].map(i => {
      const bild = leinwand(420, 230), m = new T.Mesh(new T.PlaneGeometry(1.32, 0.723), new T.MeshBasicMaterial({ map: bild, transparent: true, opacity: 0, depthWrite: false }));
      m.position.set((eng ? 0.1 : 0.35) + (i - 1) * (eng ? 1.2 : 1.45), eng ? 2.35 : 2.3, 0.1 + Math.abs(i - 1) * 0.12); m.rotation.set(-0.12, (1 - i) * 0.16, 0); m.visible = false; m.bild = bild;
      raum.gruppe.add(m); return m;
    });
    return { figur: [x, -0.48], schirm, gross: 1.2, masz: [w, t] };
  }
  leitungRaum(b, p, raum) {
    const w = this.schmal ? this.oben : 8, t = this.lt, eng = this.schmal, tb = 3.5;
    b.kasten(w, 0.03, t, '#1d1d22', 0, -0.03, 0, 0.6).strich(0.85, [-w / 2, 0, t / 2], [w / 2, 0, t / 2]);
    // Aufgabentafel an der Wand
    const bx = eng ? -w / 2 + 1.75 : -w / 2 + 1.9;
    b.kasten(2.9, 1.3, 0.06, '#101013', bx, 0.42, -t / 2 + 0.06, 0.85);
    for (const s of [-1, 1]) b.strich(0.45, [bx + s * 0.48, 0.5, -t / 2 + 0.1], [bx + s * 0.48, 1.64, -t / 2 + 0.1]);
    for (let i = 0; i < 3; i++) b.strich(0.95, [bx - 1.3 + i * 0.96, 1.58, -t / 2 + 0.1], [bx - 0.95 + i * 0.96, 1.58, -t / 2 + 0.1]);
    raum.brett = [bx, -t / 2 + 0.11]; raum.karten = new T.Group(); raum.gruppe.add(raum.karten);
    const x = eng ? 0.05 : -0.05;
    stuhl(b, x, -0.6, 1.1); tisch(b, x + 0.7, 0.2, tb, 1.02); tastatur(b, x + 0.06, 0.76, 0.32); deko(b, p.aussehen.deko, x + 0.98, 0.76, 0.46);
    const schirm = monitor(b, x + 1.75, 0.76, 0.08, 1.2, -0.17);
    pflanze(b, w / 2 - 0.55, 0, -1.35, 1.05, 12);
    return { figur: [x, -0.46], schirm, gross: 1.16, lampe: this.wandlampe(b, x, -1.45, -t / 2), masz: [w, t] };
  }
  freierRaum() {
    const gruppe = new T.Group(), b = new Bauer(), w = BREIT, t = TIEF, punkte = [];
    b.kasten(w, 0.03, t, '#121215', 0, -0.03, 0, 0.4);
    for (let i = 0; i <= 30; i++) { const k = i / 30 - 0.5; for (const s of [-1, 1]) punkte.push([k * (w - 0.5), 0.03, s * (t / 2 - 0.25), 0.8], [s * (w / 2 - 0.25), 0.03, k * (t - 0.5), 0.8]); }
    const raum = { gruppe, neu: true, ziel: new T.Vector3(), masz: [w, t], weg: [], auf: this.ruhig ? 1 : 0, phase: 0, kopfort: new T.Vector3(0, 0.7, 0) };
    raum.plus = leuchte(vorrat().plus, 1.15, { addiert: false }); raum.plus.position.set(0, 0.95, 0);
    raum.treffer = new T.Mesh(new T.BoxGeometry(w - 0.05, 1.6, t), new T.MeshBasicMaterial({ visible: false })); raum.treffer.position.y = 0.8; raum.treffer.userData.key = 'neu';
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
    const doest = s === 'wartet' && p.art === 'agent';
    f.zu.visible = doest; f.augen.visible = !doest;
    f.mund.froh.visible = s === 'fertig'; f.mund.sorge.visible = s === 'fehler'; f.mund.ruhig.visible = s !== 'fertig' && s !== 'fehler';
    raum.zeichen.visible = p.art !== 'chef' && (s === 'fertig' || s === 'fehler' || doest);
    raum.zeichen.material.map = s === 'fehler' ? v.alarm : s === 'fertig' ? v.haken : v.schlaf;
    // Schild
    const d = raum.schild;
    d.dataset.status = p.art === 'chef' ? (p.status === 'aus' ? 'aus' : 'da') : s; d.dataset.art = p.art;
    if (d.stand !== `${p.name}|${p.titel}|${p.zeile}`) { d.stand = `${p.name}|${p.titel}|${p.zeile}`; d.voll = p.name; d.name.textContent = d.kurz ? p.name.split(' ')[0] : p.name; d.titel.textContent = p.titel; d.zeile.textContent = p.zeile; d.setAttribute('aria-label', `${p.name}, ${p.titel}: ${p.zeile}`); }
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

  // ---------------------------------------------------------------- Lichtbögen: wer gerade für wen arbeitet
  ort(key) { const r = this.raeume.get(key); return r && r.kopfort.clone().add(r.ziel); }
  kurve(von, nach) { const a = this.ort(von), b = this.ort(nach); if (!a || !b) return null; const m = a.clone().lerp(b, 0.5); m.y += 1.1 + a.distanceTo(b) * 0.2; m.z += 1.6; return new T.QuadraticBezierCurve3(a, m, b); }
  zeigeBoegen() {
    const l = this.personen.find(p => p.art === 'leitung');
    for (const p of this.personen) {
      if (p.art !== 'agent') continue;
      const soll = l && p.status === 'arbeitet' && !this.notaus, k = soll && `${this.plan}${p.key}`;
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

  // ---------------------------------------------------------------- Schilder
  neuesSchild(key) {
    const d = document.createElement('button'), i = (typ, klasse) => { const e = document.createElement(typ); if (klasse) e.className = klasse; d.append(e); return e; };
    d.type = 'button'; d.className = 'schild3d';
    i('i'); const n = i('b'), t = i('span', 'rolle'), z = i('span', 'zeile');
    Object.defineProperties(d, { name: { value: n }, titel: { value: t }, zeile: { value: z } });
    d.addEventListener('click', () => this.waehle(key)); d.addEventListener('pointerenter', () => { this.unter = key; }); d.addEventListener('pointerleave', () => { this.unter = null; });
    d.addEventListener('focus', () => { if (d.matches(':focus-visible') && !this.fokus) this.schmutzig = true; });
    this.schilder.append(d);
    return d;
  }
  setzeSchilder() {
    const b = this.breite, h = this.hoehe, a = new T.Vector3(), c = new T.Vector3();
    for (const r of this.raeume.values()) {
      const [w, t] = r.masz, p = r.gruppe.position;
      a.set(p.x - w / 2, p.y, p.z + t / 2).project(this.kamera); c.set(p.x + w / 2, p.y, p.z + t / 2).project(this.kamera);
      const x1 = (a.x + 1) * b / 2, x2 = (c.x + 1) * b / 2, y = (1 - (a.y + c.y) / 2) * h / 2, breit = Math.abs(x2 - x1), d = r.schild;
      const weg = a.z > 1 || x2 < -40 || x1 > b + 40 || y < 10 || y > h + 30 || r.auf < 0.6;
      if (d.weg !== weg) { d.weg = weg; d.classList.toggle('weg', weg); }
      if (weg) continue;
      const winzig = breit < (this.schmal ? 190 : 118), max = r.plus ? 200 : Math.round(klemme(winzig ? breit : breit - 14, 60, 330)), fuer = zeichen => 46 + zeichen * 7.7, fein = winzig ? 'winzig' : max < fuer((d.voll?.length ?? 0) + d.titel.textContent.length + 1) ? 'klein' : 'voll';
      if (d.max !== max) { d.max = max; d.style.maxWidth = `${max}px`; }
      if (d.dataset.fein !== fein) d.dataset.fein = fein;
      const kurz = !!d.voll && max < fuer(d.voll.length); // zu schmal für den ganzen Namen: Vorname genügt
      if (d.kurz !== kurz) { d.kurz = kurz; if (d.voll) d.name.textContent = kurz ? d.voll.split(' ')[0] : d.voll; }
      d.style.transform = `translate(${((x1 + x2) / 2).toFixed(1)}px, ${(y + 5).toFixed(1)}px) translateX(-50%)`;
    }
  }

  // ---------------------------------------------------------------- Kamera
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
  uebersicht(key = null, sofort = false) {
    if (!this.ecken || !this.breite) return;
    const r = key && this.raeume.get(key);
    this.fokus = r ? key : null; this.frei = false;
    const schmal = this.kamera.aspect < 0.95, az = r ? -0.2 : schmal ? -0.16 : -0.3, neig = r ? 0.34 : schmal ? 0.56 : 0.46;
    let punkte = this.ecken;
    if (r) { const [w, t] = r.masz, z = r.ziel, b = Math.min(w, 5.2) / 2; punkte = []; for (const x of [-b, b]) for (const y of [-0.45, 2.15]) for (const q of [-t / 2, t / 2]) punkte.push([z.x + x, z.y + y, z.z + q]); }
    Object.assign(this.ziel, { az, neig }, this.passe(punkte, az, neig, r ? 0.9 : 0.965, schmal && !r ? -0.24 : 0)); // am Handy bleibt unten Platz für die Knöpfe
    this.weiteste = r ? this.weiteste ?? this.ziel.d : this.ziel.d;
    if (sofort) { Object.assign(this.sicht, { az, neig, d: this.ziel.d }); this.sicht.z.copy(this.ziel.z); }
    this.schmutzig = true;
  }
  naeher(faktor) { this.frei = true; this.ziel.d = klemme(this.ziel.d * faktor, 5, (this.weiteste ?? 60) * 1.35); this.schmutzig = true; }
  schiebe(dx, dy) {
    const m = this.sicht.d * Math.tan(this.kamera.fov * Math.PI / 360) * 2 / this.hoehe, z = this.ziel.z, az = this.sicht.az;
    z.x = klemme(z.x - Math.cos(az) * dx * m, -14, 14); z.z += Math.sin(az) * dx * m;
    // Senkrecht der Treppe folgen: nach unten heißt auch nach vorn.
    const s = dy * m * 0.72; z.y = klemme(z.y + s, this.boden, 3); z.z = klemme(z.z - s * TIEF / H, -3, this.zAgent + 30);
    this.frei = true; this.schmutzig = true;
  }
  bedienung() {
    const b = this.bild, finger = new Map();
    let weg = 0, abstand = 0, taste = 0;
    const strahl = new T.Raycaster(), wo = e => { const k = b.getBoundingClientRect(); return new T.Vector2((e.clientX - k.left) / k.width * 2 - 1, 1 - (e.clientY - k.top) / k.height * 2); };
    this.treffe = e => { strahl.setFromCamera(wo(e), this.kamera); return strahl.intersectObjects([...this.raeume.values()].map(r => r.treffer), false)[0]?.object.userData.key ?? null; };
    b.addEventListener('contextmenu', e => e.preventDefault());
    b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); finger.set(e.pointerId, [e.clientX, e.clientY]); if (finger.size === 1) { weg = 0; taste = e.button; } abstand = 0; });
    b.addEventListener('pointermove', e => {
      const k = b.getBoundingClientRect(); this.maus = [(e.clientX - k.left) / k.width - 0.5, (e.clientY - k.top) / k.height - 0.5];
      const f = finger.get(e.pointerId);
      if (!f) { if (e.pointerType === 'mouse') { this.unter = this.treffe(e); b.style.cursor = this.unter ? 'pointer' : 'grab'; } return; }
      const dx = e.clientX - f[0], dy = e.clientY - f[1];
      f[0] = e.clientX; f[1] = e.clientY; weg += Math.abs(dx) + Math.abs(dy);
      if (weg < 6) return;
      if (finger.size === 2) {
        const [p, q] = [...finger.values()], neu = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (abstand) this.naeher(abstand / neu);
        abstand = neu; this.schiebe(dx / 2, dy / 2);
      } else if (taste === 2 || e.shiftKey || taste === 1) this.schiebe(dx, dy);
      else { this.frei = true; b.style.cursor = 'grabbing'; this.ziel.az = klemme(this.ziel.az - dx * 0.0042, -1.15, 1.15); if (e.pointerType === 'mouse') this.ziel.neig = klemme(this.ziel.neig + dy * 0.0035, 0.14, 1.3); else this.schiebe(0, dy); this.schmutzig = true; }
    });
    const los = e => { if (!finger.delete(e.pointerId)) return; abstand = 0; if (e.type === 'pointerup' && weg < 6 && !finger.size && taste === 0) { const k = this.treffe(e); this.waehle(k); } };
    b.addEventListener('pointerup', los); b.addEventListener('pointercancel', los);
    b.addEventListener('pointerleave', () => { this.unter = null; this.maus = [0, 0]; });
    b.addEventListener('wheel', e => { e.preventDefault(); this.naeher(Math.exp(klemme(e.deltaY, -240, 240) * 0.0011)); }, { passive: false });
    b.addEventListener('keydown', e => {
      const s = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key];
      if (s) this.schiebe(...s); else if (e.key === '+') this.naeher(0.85); else if (e.key === '-') this.naeher(1.18); else if (e.key === 'Escape') this.waehle(null); else return;
      e.preventDefault();
    });
    b.addEventListener('webglcontextlost', e => { e.preventDefault(); this.verloren = true; }); b.addEventListener('webglcontextrestored', () => { this.verloren = false; this.r.shadowMap.needsUpdate = true; this.schmutzig = true; });
  }

  // ---------------------------------------------------------------- Bild
  groesse() {
    const b = this.kasten.clientWidth, h = this.kasten.clientHeight;
    this.sichtbar = !!(b && h);
    if (!this.sichtbar) return;
    const vorher = this.breite; this.breite = b; this.hoehe = h;
    this.feinste = Math.min(devicePixelRatio || 1, 2); this.feinheit ??= this.feinste;
    this.r.setPixelRatio(this.feinheit); this.r.setSize(b, h, false);
    for (const p of [this.punkte, this.feinpunkte, this.welle, this.ledstoff]) if (p) p.uniforms.px.value = this.feinheit;
    this.kamera.aspect = b / h; this.kamera.updateProjectionMatrix();
    if (this.personen) { this.stand({ personen: this.personen, notaus: this.notaus, auswahl: this.auswahl, karten: this.karten }); if (!vorher && this.ruhig) this.uebersicht(this.fokus, true); }
    this.schmutzig = true;
  }
  starte() { if (this.an) return; this.an = true; this.letzte = performance.now(); this.groesse(); requestAnimationFrame(this.schleife); }
  halte() { this.an = false; }
  /** Übersetzt die Farbprogramme nebenher, damit das erste Bild die Seite nicht anhält. */
  bereite() { this.groesse(); return Promise.race([this.r.compileAsync(this.szene, this.kamera).catch(() => {}), new Promise(f => setTimeout(f, 6000))]); }
  schleife(jetzt) {
    if (!this.an) return;
    requestAnimationFrame(this.schleife);
    this.messe((jetzt - (this.takt ?? jetzt)) / 1000); this.takt = jetzt;
    if (this.verloren || !this.sichtbar || !this.personen || (this.ruhig && !this.schmutzig)) { this.letzte = jetzt; return; }
    // Höchstens gut 60 Bilder je Sekunde, halb so viele, solange jemand in einem anderen Fenster arbeitet.
    if (jetzt - this.letzte < (document.hasFocus() || jetzt - this.beruehrt < 2000 ? 12 : 30)) return;
    const dt = Math.min(0.25, (jetzt - this.letzte) / 1000);
    this.letzte = jetzt; this.schmutzig = false;
    if (!this.ruhig) this.zeit += dt;
    this.bewege(this.ruhig ? 9 : dt);
    this.r.render(this.szene, this.kamera);
    this.setzeSchilder();
    if (!this.gezeigt) { this.gezeigt = true; this.kasten.classList.remove('laedt'); }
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
    for (const p of [this.punkte, this.feinpunkte, this.welle, this.ledstoff]) p.uniforms.px.value = Math.max(1, fein);
  }
  bewege(dt) {
    const zu = k => 1 - Math.exp(-dt * k), t = this.zeit, s = this.sicht, z = this.ziel, tempo = zu(this.frei ? 9 : 2.6);
    s.az += (z.az - s.az) * tempo; s.neig += (z.neig - s.neig) * tempo; s.d += (z.d - s.d) * tempo; s.z.lerp(z.z, tempo);
    this.schwenk = (this.schwenk ?? 0) + ((this.ruhig || this.frei ? 0 : Math.sin(t * 0.16) * 0.022 + this.maus[0] * 0.07) - (this.schwenk ?? 0)) * zu(2);
    const az = s.az + this.schwenk, ne = s.neig;
    this.kamera.position.set(s.z.x + Math.sin(az) * Math.cos(ne) * s.d, s.z.y + Math.sin(ne) * s.d, s.z.z + Math.cos(az) * Math.cos(ne) * s.d);
    this.kamera.lookAt(s.z); this.kamera.updateMatrixWorld();
    this.szene.fog.near = s.d + 8; this.szene.fog.far = s.d + 62;
    this.welle.uniforms.zeit.value = t; this.ledstoff.uniforms.hell.value = this.notaus ? 0.2 : 0.75 + 0.25 * Math.sin(t * 7) * Math.sin(t * 2.3);
    this.leuchtfeuer.material.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.6)) ** 6;

    let i = 0;
    for (const r of this.raeume.values()) {
      if (r.auf < 1) { r.auf = Math.min(1, r.auf + dt / (0.75 + i * 0.05)); r.gruppe.scale.y = Math.max(0.001, sanft(r.auf)); this.r.shadowMap.needsUpdate = true; }
      i++;
      if (!r.neu && r.gruppe.position.distanceToSquared(r.ziel) > 1e-5) { r.gruppe.position.lerp(r.ziel, zu(5)); this.r.shadowMap.needsUpdate = true; }
      r.neu = false;
      if (r.plus) { r.plus.position.y = 0.95 + Math.sin(t * 1.4) * 0.05; const g = this.unter === 'neu' ? 1.4 : 1.15; r.plus.scale.setScalar(r.plus.scale.x + (g - r.plus.scale.x) * zu(8)); continue; }
      this.bewegeRaum(r, t, zu);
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
  bewegeRaum(r, t, zu) {
    const f = r.figur, q = t + r.phase, unter = this.unter === r.p.key, gewaehlt = this.auswahl === r.p.key;
    r.hell += (Math.min(1.12, r.zielHell + (unter ? 0.18 : 0)) - r.hell) * zu(3.2);
    r.stoff.color.setScalar(0.42 + r.hell * 0.58); r.figurstoff.color.setScalar(0.4 + r.hell * 0.6); r.linien.color.setScalar(0.45 + r.hell * 0.65);
    if (r.wand) r.wand.material.opacity = 0.3 + r.hell * 0.7;
    if (r.kegel) { r.kegel.material.opacity = klemme((r.hell - 0.45) * 1.7, 0.04, 1); r.fleck.material.opacity = klemme((r.hell - 0.42) * 0.42, 0.01, 0.3); }
    if (r.stehlicht) r.stehlicht.material.opacity = klemme(r.hell - 0.42, 0, 1) * 0.75;
    r.schein.material.opacity += (r.zielSchein * (1 + 0.08 * Math.sin(q * 5)) - r.schein.material.opacity) * zu(4);
    r.rand.material.opacity += ((gewaehlt ? 1 : unter ? 0.7 : 0) - r.rand.material.opacity) * zu(9);
    // Bewegung der Figur
    const k = f.kopf, doest = f.zu.visible, wach = r.tippt, aus = r.p.status === 'aus';
    const nickX = doest ? 0.3 + Math.sin(q * 0.9) * 0.05 : wach ? 0.06 + Math.sin(q * 1.3) * 0.035 : -0.08 + (aus ? 0 : Math.sin(q * 0.8) * 0.02);
    const nickY = doest ? 0 : wach ? 0.16 + Math.max(-0.2, Math.sin(q * 0.42)) * 0.24 : aus ? 0 : Math.sin(q * 0.37) * 0.14, nickZ = doest ? 0.1 : Math.sin(q * 0.55) * 0.02;
    const w = zu(6); k.rotation.x += (nickX - k.rotation.x) * w; k.rotation.y += (nickY - k.rotation.y) * w; k.rotation.z += (nickZ - k.rotation.z) * w;
    f.gruppe.scale.y = f.gruppe.scale.x * (1 + Math.sin(q * 1.7) * 0.006);
    f.links.rotation.x = wach ? -0.03 + Math.sin(q * 21) * 0.05 : 0; f.rechts.rotation.x = wach ? -0.03 + Math.sin(q * 24.5 + 1) * 0.05 : 0;
    f.augen.scale.y = q % 4.7 > 4.58 ? 0.12 : 1;
    if (wach) r.code.offset.y = (r.code.offset.y - 0.0016 - 0.0012 * Math.sin(q * 2)) % 1;
    if (r.zeichen.visible) { r.zeichen.position.y = r.zeichenY + Math.sin(q * 1.9) * 0.045; r.zeichen.material.opacity = doest ? 0.45 + 0.35 * Math.sin(q * 1.4) : 1; }
    if (r.tafeln) r.tafeln.forEach((m, j) => { m.material.opacity += ((m.zeigt ? 1 : 0) - m.material.opacity) * zu(5); if (!m.zeigt && m.material.opacity < 0.02) m.visible = false; m.position.y += ((this.chefBreit < 6 ? 2.45 : 2.52) + Math.sin(q * 1.1 + j) * 0.03 - m.position.y) * w; });
  }
}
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
