// Der Spielautomat in der Sofaecke: ausweichen auf zwei bis drei Spuren. Läuft nur, solange jemand davorsteht.
export class Automat {
  /** bild ist eine Leinwand mit male(), z eine Zufallsquelle. */
  constructor(bild, z = Math.random) { this.bild = bild; this.z = z; this.beste = 0; this.an = false; this.ruhebild(); }
  beginne() { this.an = true; this.spur = 1; this.x = 1; this.punkte = 0; this.zeit = 0; this.andere = []; this.naechstes = 0.8; this.aus = 0; }
  ende() { this.an = false; this.ruhebild(); }
  /** richtung: -1 links, 1 rechts */
  lenke(richtung) { if (this.aus) { if (this.aus > 0.6) this.beginne(); return; } this.spur = Math.min(2, Math.max(0, this.spur + richtung)); }
  takt(dt) {
    if (!this.an) return;
    dt = Math.min(dt, 0.05);
    if (this.aus) { this.aus += dt; return; }
    this.zeit += dt; this.punkte += dt * 10; this.x += (this.spur - this.x) * Math.min(1, dt * 14);
    const tempo = 0.55 + Math.min(0.9, this.zeit * 0.02);
    if ((this.naechstes -= dt) <= 0) { this.andere.push({ s: Math.floor(this.z() * 3), y: 0 }); this.naechstes = 0.95 / (tempo + 0.35); }
    for (const a of this.andere) a.y += dt * tempo;
    this.andere = this.andere.filter(a => a.y < 1.15);
    if (this.andere.some(a => a.y > 0.82 && a.y < 1 && Math.abs(a.s - this.x) < 0.6)) { this.aus = 0.001; this.beste = Math.max(this.beste, Math.floor(this.punkte)); }
    this.male();
    if (this.aus) this.male();
  }
  strasse(g, b, h) {
    g.fillStyle = '#060608'; g.fillRect(0, 0, b, h); g.strokeStyle = '#fff'; g.lineWidth = 4;
    g.beginPath(); g.moveTo(14, h); g.lineTo(98, 70); g.lineTo(158, 70); g.lineTo(242, h); g.stroke();
  }
  male() {
    this.bild.male((g, b, h) => {
      this.strasse(g, b, h);
      const ort = (s, y) => { const t = y * y, w = 20 + 56 * t; return [128 + (s - 1) * w, 70 + (h - 70) * t, w * 0.72]; };
      g.fillStyle = '#8a8a92';
      for (let i = 0; i < 6; i++) { const y = (i / 6 + this.zeit * 0.9) % 1; for (const s of [0.5, 1.5]) { const [x, q, w] = ort(s, y); g.fillRect(x - w * 0.04, q, Math.max(1.5, w * 0.08), w * 0.35); } }
      const wagen = (s, y, farbe) => { const [x, q, w] = ort(s, y); g.fillStyle = farbe; g.fillRect(x - w / 2, q - w * 0.5, w, w * 0.5); g.fillRect(x - w * 0.34, q - w * 0.78, w * 0.68, w * 0.3); };
      for (const a of this.andere) wagen(a.s, a.y, '#dcdcdf');
      wagen(this.x, 0.93, '#ff5a4d');
      g.fillStyle = '#fff'; g.font = '740 26px Overpass, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.fillText(String(Math.floor(this.punkte)), b / 2, 42);
      if (this.aus) { g.fillStyle = 'rgba(6,6,8,.82)'; g.fillRect(0, 84, b, 96); g.fillStyle = '#fff'; g.font = '740 30px Overpass, "Segoe UI", sans-serif'; g.fillText('Unfall!', b / 2, 124); g.font = '560 20px Overpass, "Segoe UI", sans-serif'; g.fillText(`Bestwert ${this.beste}`, b / 2, 158); }
    });
  }
  ruhebild() {
    this.bild.male((g, b, h) => { this.strasse(g, b, h); g.fillStyle = '#ff5a4d'; g.fillRect(150, 178, 46, 26); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '740 30px Overpass, "Segoe UI", sans-serif'; g.fillText('PRESS E', b / 2, 46); });
  }
}
