// Wie sich eine laufende Figur hält: gehen, sitzen, springen, Skateboard fahren, trinken und alle Emotes.
import { winkel } from './laufen.js';

export const GEHEN = 3.3, RENNEN = 6.2, ROLLEN = 9;
/** Haltungen, wie sie auch über die Leitung gehen. */
export const STEHT = 0, SITZT = 1, WINKT = 2, TANZT = 3;
const { sin, cos, abs, max, min, floor, PI } = Math, klemme = (w, a, b) => min(b, max(a, w));

/**
 * Die Emotes. h ist die Nummer der Haltung, dauer in Sekunden (ohne = bis man sich bewegt).
 * pose bekommt die Zeit seit Beginn und liefert Winkel: al/ar Arme [x, z], bl/br Beine [x, z], kl/kr Knie, dreh Körper [x, y, z], y Höhe, kopf [x, y, z].
 */
export const EMOTES = [
  { h: WINKT, name: 'Winken', taste: '1', dauer: 2.4, ton: 'wink', pose: t => ({ ar: [-0.15, 2.55 + sin(t * 11) * 0.38] }) },
  { h: TANZT, name: 'Tanzen', taste: '2', pose: t => { const k = t * 7.4, s = sin(k); return { al: [-0.4, -1.5 - s * 0.9], ar: [-0.4, 1.5 - s * 0.9], bl: [-0.55 * max(0, s), -0.12], br: [-0.55 * max(0, -s), 0.12], kl: 0.9 * max(0, s), kr: 0.9 * max(0, -s), y: abs(s) * 0.07, dreh: [0, sin(k / 2) * 0.45, s * 0.07], kopf: [0, 0, s * 0.1] }; } },
  { h: 5, name: 'Jubeln', taste: '3', dauer: 3, ton: 'jubel', pose: t => { const k = abs(sin(t * 7)); return { al: [-0.2, -2.6 - k * 0.25], ar: [-0.2, 2.6 + k * 0.25], y: k * 0.22, bl: [-0.3 * k, -0.1], br: [-0.3 * k, 0.1], kl: 0.6 * k, kr: 0.6 * k, kopf: [-0.25, 0, 0] }; } },
  { h: 6, name: 'Klatschen', taste: '4', dauer: 3, ton: 'klatsch', takt: 0.31, pose: t => { const k = abs(sin(t * PI / 0.31)); return { al: [-1.35, 0.62 - k * 0.5], ar: [-1.35, -0.62 + k * 0.5], kopf: [0.05, 0, 0] }; } },
  { h: 7, name: 'Daumen hoch', taste: '5', dauer: 2.4, ton: 'ping', pose: t => ({ ar: [-1.75 + sin(min(t, 0.6) * 9) * 0.12, 0.12], kopf: [0.14 * sin(t * 6), 0, 0] }) },
  { h: 8, name: 'Dab', taste: '6', dauer: 1.9, ton: 'wusch', pose: () => ({ al: [-0.3, -2.15], ar: [-2.3, -0.75], dreh: [0.16, 0.1, 0.16], kopf: [0.5, -0.55, 0.1], bl: [0.1, -0.2], br: [-0.1, 0.2] }) },
  { h: 9, name: 'Verbeugen', taste: '7', dauer: 2.2, ton: 'wusch', pose: t => { const k = sin(klemme(t / 2.2, 0, 1) * PI); return { dreh: [0.95 * k, 0, 0], bl: [-0.95 * k, 0], br: [-0.95 * k, 0], al: [0.2, 0.55 * k], ar: [0.45 * k, 0.25], kopf: [0.35 * k, 0, 0], z: -0.35 * k }; } },
  { h: 10, name: 'Roboter', taste: '8', ton: 'robot', takt: 0.5, pose: t => { const k = floor(t * 2), a = [[-1.5, 0], [0, -1.55], [-1.5, 0], [-2.6, 0]][k % 4], b = [[0, 0], [-1.5, 0], [-2.6, 0], [0, 1.55]][k % 4]; return { al: a, ar: b, dreh: [0, [0, 0.4, 0, -0.4][k % 4], 0], kopf: [0, [0.5, 0, -0.5, 0][k % 4], 0], bl: [k % 2 ? -0.18 : 0, 0], br: [k % 2 ? 0 : -0.18, 0], kl: k % 2 ? 0.3 : 0, kr: k % 2 ? 0 : 0.3 }; } },
  { h: 11, name: 'Breakdance', taste: '9', dauer: 4.2, ton: 'beat', takt: 0.42, pose: t => { const k = t * 9; return { dreh: [-1.25, k, 0], y: -0.12 + abs(sin(k)) * 0.05, bl: [-1.1 + sin(k * 1.5) * 0.5, -0.75], br: [-1.1 - sin(k * 1.5) * 0.5, 0.75], kl: 0.3, kr: 0.3, al: [0.9, -0.7], ar: [0.9, 0.7], hart: true }; } },
  { h: 12, name: 'Liegestütze', taste: '0', ton: 'puste', takt: 1.3, pose: t => { const k = (cos(t * 2 * PI / 1.3) + 1) / 2; return { dreh: [1.42, 0, 0], y: 0.02 + k * 0.17, z: -0.55, bl: [0.08, -0.05], br: [0.08, 0.05], kl: 0, kr: 0, al: [-1.5 + (1 - k) * 0.35, -0.25 - (1 - k) * 0.5], ar: [-1.5 + (1 - k) * 0.35, 0.25 + (1 - k) * 0.5], kopf: [-0.5, 0, 0] }; } },
  { h: 13, name: 'Oh nein', dauer: 2.8, ton: 'seufz', sorge: true, pose: t => ({ ar: [-2.45, -0.5], al: [0, 0.05], kopf: [0.38, sin(t * 5) * 0.16, 0], dreh: [0.08, 0, 0] }) },
  { h: 14, name: 'Salutieren', dauer: 2.2, ton: 'ping', pose: () => ({ ar: [-1.9, 0.85], al: [0, 0], kopf: [-0.06, 0, 0] }) },
  { h: 15, name: 'Lachen', dauer: 2.8, ton: 'lach', pose: t => { const k = abs(sin(t * 13)); return { al: [-0.95, 0.5], ar: [-0.95, -0.5], dreh: [-0.12 + k * 0.05, 0, 0], kopf: [-0.3 + k * 0.1, 0, sin(t * 6) * 0.08], y: k * 0.02 }; } },
];
export const HOECHSTE = 15;
const NACH = new Map(EMOTES.map(e => [e.h, e]));
export const emote = h => NACH.get(h);

/** Einen Augenblick weiter. welt kennt die Sitze, wer in der Nähe steht, und spielt Töne ab. */
export function bewegeFigur(w, dt, jetzt, welt) {
  if (w.spur) {
    const o = w.spur.bei(jetzt), v = Math.hypot(o.x - w.x, o.z - w.z) / max(dt, 0.001);
    w.x = o.x; w.z = o.z; w.r = o.r; w.hoch = o.y ?? 0; w.tempo += (min(v, 11) - w.tempo) * (1 - Math.exp(-dt * 10));
  }
  const f = w.f, [l, r] = f.beine, faehrt = w.s > 0 && w.h !== SITZT, sitzt = w.h === SITZT, e = sitzt ? null : NACH.get(w.h), g = welt.ruhig ? 0 : 1, luft = w.hoch > 0.03;
  const lauf = faehrt ? 0 : min(1, w.tempo / GEHEN), renn = faehrt ? 0 : klemme((w.tempo - GEHEN) / (RENNEN - GEHEN), 0, 1);
  if (w.h !== w.warH) { w.warH = w.h; w.seitH = 0; w.schlag = -1; if (e?.ton && !e.takt) welt.klang(e.ton, w); }
  w.seitH += dt; w.t += dt; const vorher = w.schritt; w.schritt += (faehrt ? 0 : w.tempo) * dt * 2.35;
  if (e?.takt && floor(w.seitH / e.takt) !== w.schlag) { w.schlag = floor(w.seitH / e.takt); if (!e.dauer || w.seitH < e.dauer) welt.klang(e.ton, w); }
  if (lauf > 0.25 && !luft && floor(vorher / PI) !== floor(w.schritt / PI)) welt.klang('schritt', w, 0.55 + renn * 0.45);
  if (w.warLuft !== luft) { welt.klang(luft ? 'hopp' : faehrt ? 'brett' : 'lande', w, 0.8); if (!luft) w.federn = 1; w.warLuft = luft; }
  w.federn = max(0, (w.federn ?? 0) - dt * 5);
  const s = sin(w.schritt), c = cos(w.schritt), t = w.t, weit = (0.62 + renn * 0.35) * lauf;
  // Ziel dieser Haltung
  let p = { bl: [-s * weit, 0], br: [s * weit, 0], kl: max(0, -c) * weit * 1.5 + 0.04, kr: max(0, c) * weit * 1.5 + 0.04, al: [s * weit * 0.95, -0.05], ar: [-s * weit * 0.95, 0.05], y: abs(c) * 0.045 * lauf * g, dreh: [(0.05 + renn * 0.1) * lauf, 0, 0], z: 0 };
  if (sitzt) p = { ...p, bl: [-1.5, 0], br: [-1.5, 0], kl: 1.42, kr: 1.42, al: w.arbeitet ? [-1.1 + sin(t * 19) * 0.05, 0.1] : [-0.75, 0.12], ar: w.arbeitet ? [-1.1 + sin(t * 22 + 1) * 0.05, -0.1] : [-0.75, -0.12], y: 0, dreh: [0, 0, 0] };
  else if (faehrt) {
    const stoss = w.tempo < 5 && w.tempo > 0.4 && w.tritt ? max(0, sin(t * 6.5)) : 0; w.schwung = (w.schwung ?? 0) + ((w.tritt ? 1 : 0) - (w.schwung ?? 0)) * min(1, dt * 4);
    p = { bl: [-0.35, -0.2], br: [-0.35 + stoss * 0.9, 0.2], kl: 0.55, kr: 0.55 - stoss * 0.45, al: [-0.15, -0.75 - sin(t * 2.2) * 0.1], ar: [-0.15, 0.75 + sin(t * 2.2 + 1) * 0.1], y: 0.085, dreh: [0.1, 1.25, 0], z: 0, kopf: [0, -1.05, 0] };
  } else if (e) p = { ...p, y: 0, dreh: [0, 0, 0], ...e.pose(g ? w.seitH : 0.4) };
  if (luft) p = { ...p, bl: [-0.75, -0.08], br: [-0.35, 0.08], kl: 1.05, kr: 0.85, ...(!faehrt && { al: [-0.5, -1.1], ar: [-0.5, 1.1] }) };
  // Die Tasse bleibt gerade, beim Trinken geht sie zum Mund.
  const schluck = w.k === 2; w.trinkt = (w.trinkt ?? 0) + ((schluck ? 1 : 0) - (w.trinkt ?? 0)) * min(1, dt * 7);
  if (w.k) { p.ar = [-1.05 - w.trinkt * 1.05, -0.12 - w.trinkt * 0.42]; if (w.h === WINKT && !sitzt) p.al = [-0.15, -2.55 - sin(t * 11) * 0.38]; if (w.trinkt > 0.4) p.kopf = [-0.22 * w.trinkt, 0, 0]; }
  const zu = 1 - Math.exp(-dt * 14), nach = (o, [x, z]) => { o.rotation.x += (x - o.rotation.x) * zu; o.rotation.z += (z - o.rotation.z) * zu; };
  nach(l, p.bl); nach(r, p.br); nach(l.knie, [p.kl, 0]); nach(r.knie, [p.kr, 0]); nach(f.links, p.al); nach(f.rechts, p.ar);
  w.tasse.visible = !!w.k; w.tasse.rotation.x = 1.05 + w.trinkt * 0.55;
  const froh = !!e && !e.sorge; f.mund.froh.visible = froh; f.mund.sorge.visible = !!e?.sorge; f.mund.ruhig.visible = !e; f.augen.scale.y = t % 4.3 > 4.18 || (e?.h === 15) ? 0.12 : 1;
  const y = sitzt ? welt.sitzhoehe(w) : 0; w.y += (y - w.y) * zu;
  w.neig ??= [0, 0, 0, 0, 0]; const weich = p.hart ? 1 : zu, ziel = [...p.dreh, p.y, p.z]; for (let i = 0; i < 5; i++) w.neig[i] += (ziel[i] - w.neig[i]) * (i === 1 && p.hart ? 1 : i === 3 && lauf > 0.1 ? 1 : weich === 1 ? zu : weich);
  if (!p.hart && abs(w.neig[1]) > PI) w.neig[1] = winkel(0, w.neig[1]);
  f.gruppe.position.set(0, w.y + w.neig[3] + w.hoch - sin(w.federn * PI) * 0.06, w.neig[4]); f.gruppe.rotation.set(w.neig[0], w.neig[1], w.neig[2], 'YXZ');
  // Blick zu dem, der einem gegenübersteht
  let kopf = lauf > 0.2 ? 0 : sin(t * 0.5) * 0.12 * g, nick = 0, schief = 0;
  if (p.kopf) [nick, kopf, schief] = p.kopf;
  else if (lauf < 0.2) { const n = welt.naechster(w); if (n) { kopf = klemme(winkel(w.r, Math.atan2(n[0] - w.x, n[1] - w.z)), -0.95, 0.95); nick = 0.04; } }
  const k = zu * (p.kopf ? 1 : 0.5); f.kopf.rotation.y += (kopf - f.kopf.rotation.y) * k; f.kopf.rotation.x += (nick - f.kopf.rotation.x) * k; f.kopf.rotation.z += (schief - f.kopf.rotation.z) * k;
  w.gruppe.position.set(w.x, 0, w.z); w.gruppe.rotation.y = w.r; w.schatten.visible = !sitzt; w.schatten.scale.setScalar(1 - min(0.5, w.hoch * 0.6));
}
