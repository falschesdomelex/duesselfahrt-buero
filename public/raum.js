// Zeichnet die Räume aus Linien und Punkten: Chefbüros, Teamleitung und die Büros der Agents.
import { teile } from './figur.js';

// Fester Zufall je Raum, damit Einrichtung und Skyline beim Neuzeichnen gleich bleiben.
export function wuerfel(saat) {
  let s = (saat * 2654435761) >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const DUNKEL = '#0b0b0d', FLAECHE = '#141417';
const r = (x, y, w, h, f, mehr = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${f}" ${mehr}/>`;
/** Feine Linie. */
const li = (d, o = 0.55, b = 1, f = 'none') => `<path d="${d}" fill="${f}" stroke="#fff" stroke-opacity="${o}" stroke-width="${b}" stroke-linecap="round" stroke-linejoin="round"/>`;
/** Linie aus Punkten. */
const pu = (d, o = 0.5, b = 1.2, abstand = 3.6) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${o}" stroke-width="${b}" stroke-linecap="round" stroke-dasharray="0 ${abstand}"/>`;
const kasten = (x, y, w, h, o = 0.55, f = FLAECHE, rund = 2) => r(x, y, w, h, f, `rx="${rund}" stroke="#fff" stroke-opacity="${o}"`);

/** Gemeinsame Verläufe und Ausschnitte, einmal pro Seite. */
export const VORLAGEN = `<svg class="vorlagen" width="0" height="0" aria-hidden="true"><defs>
  <linearGradient id="v-licht" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".26"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="v-tisch" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2b30"/><stop offset="1" stop-color="#17171a"/></linearGradient>
  <radialGradient id="v-schein"><stop offset="0" stop-color="#fff" stop-opacity=".34"/><stop offset=".5" stop-color="#fff" stop-opacity=".09"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
  <radialGradient id="v-schein-rot"><stop offset="0" stop-color="#ff5a4d" stop-opacity=".5"/><stop offset="1" stop-color="#ff5a4d" stop-opacity="0"/></radialGradient>
</defs></svg>`;

/** Fenster mit der Stadt bei Nacht. Mit Turm steht der Rheinturm in der Mitte. */
function fenster(x, y, w, h, saat, sprossen, turm = false) {
  const z = wuerfel(saat), u = y + h, teile = [r(x, y, w, h, '#050506')];
  let sterne = '';
  for (let i = 0; i < w / 9; i++) sterne += `M${(x + z() * w).toFixed(1)} ${(y + 3 + z() * h * 0.45).toFixed(1)}h0`;
  teile.push(`<path d="${sterne}" stroke="#fff" stroke-opacity=".45" stroke-width="1" stroke-linecap="round"/>`);
  const tx = x + w * 0.66;
  let haus = `M${x} ${u}`, lichter = '', hx = x;
  while (hx < x + w - 1) {
    const b = Math.min(10 + z() * 15, x + w - hx), nah = turm && hx + b > tx - 12 && hx < tx + 12, hh = h * (nah ? 0.14 : 0.2 + z() * 0.36);
    haus += `V${(u - hh).toFixed(1)}h${b.toFixed(1)}`;
    for (let fy = u - hh + 5; fy < u - 3; fy += 5.5) for (let fx = hx + 3.5; fx < hx + b - 2; fx += 4.5) if (z() < 0.4) lichter += `M${fx.toFixed(1)} ${fy.toFixed(1)}h0`;
    hx += b;
  }
  teile.push(li(`${haus}V${u}`, 0.4, 0.9), `<path d="${lichter}" stroke="#fff" stroke-opacity=".75" stroke-width="1.5" stroke-linecap="round"/>`);
  if (turm) {
    const o = y + h * 0.08, k = y + h * 0.3;
    teile.push(li(`M${tx - 2.5} ${u}L${tx - 1.6} ${k + 13}M${tx + 2.5} ${u}L${tx + 1.6} ${k + 13}M${tx} ${o}V${k}M${tx - 2} ${k}h4l1.500 3.500 5 3-.6 4-5 4h-6l-5-4-.6-4 5-3z`, 0.85, 1.1), `<circle cx="${tx}" cy="${o}" r="1.700" fill="#fff"/>`);
  }
  let rahmen = `M${x} ${y}H${x + w}V${u}H${x}Z`;
  for (let i = 1; i < sprossen; i++) rahmen += `M${x + (w / sprossen) * i} ${y}V${u}`;
  return `${teile.join('')}${li(rahmen, 0.6, 1.2)}${li(`M${x - 6} ${u + 5}H${x + w + 6}`, 0.6, 1.2)}`;
}

function pflanze(x, y, g = 1) {
  return `<g transform="translate(${x} ${y}) scale(${g})"><g>${li('M0-15C-3-30-16-34-20-32C-18-22-8-14 0-15Z', 0.55, 1, DUNKEL)}${li('M0-15C2-34 14-40 19-37C18-26 9-14 0-15Z', 0.55, 1, DUNKEL)}${li('M0-15C-6-30-4-44 1-48C7-40 6-26 0-15Z', 0.75, 1, DUNKEL)}${pu('M0-17V-42M-2-17L-15-29M2-17L15-33', 0.5, 0.9, 2.8)}</g>${li('M-10-15H10L7 0H-7Z', 0.7, 1, FLAECHE)}</g>`;
}

function deko(art, x, y) {
  const d = {
    tasse: `${li('M5-8q6 0 4 5t-5 2', 0.8, 1.3)}${r(-5, -10, 10, 10, '#e9e9ec', 'rx="2"')}<path d="M-2-13q-2-3 0-5M2-13q-2-3 0-5" fill="none" stroke="#fff" stroke-opacity=".6" stroke-linecap="round"/>`,
    pflanze: `${li('M0-7C-2-15-9-16-10-15C-9-10-4-7 0-7ZM0-7C1-17 8-19 10-17C9-11 4-7 0-7Z', 0.8, 1, '#3a3a3f')}${li('M-5-8H5L4 0H-4Z', 0.8, 1, FLAECHE)}`,
    ente: '<path d="M-7-3C-8-9-2-8 0-7C2-9 8-8 7-3C6 1-6 1-7-3Z" fill="#dcdcdf"/><circle cx="-3" cy="-10" r="4" fill="#dcdcdf"/><path d="M-7-10l-3.500 1.200 3.500 1.200z" fill="#8a8a90"/><circle cx="-4.200" cy="-11" r=".8" fill="#0b0b0d"/>',
    flasche: `${kasten(-3.5, -15, 7, 15, 0.8, '#3a3a3f', 2.5)}${r(-2, -18, 4, 3.5, '#e9e9ec', 'rx="1"')}`,
    buecher: `${kasten(-9, -4, 18, 4, 0.7, '#2c2c31', 1)}${kasten(-7, -8, 16, 4, 0.7, '#8a8a90', 1)}${kasten(-9, -12, 15, 4, 0.7, '#2c2c31', 1)}`,
    kaktus: `<path d="M0-5V-17M0-9H-6V-13M0-7H6V-12" fill="none" stroke="#a8a8ad" stroke-width="4.500" stroke-linecap="round" stroke-linejoin="round"/>${li('M-5-6H5L4 0H-4Z', 0.8, 1, FLAECHE)}`,
  };
  return `<g transform="translate(${x} ${y})">${d[art] ?? d.tasse}</g>`;
}

/** Laufender Programmtext, passend zum Bildschirm. */
function code(saat) {
  const z = wuerfel(saat + 77);
  let hell = '', matt = '';
  // Nach 15 Zeilen (74 Einheiten) wiederholt sich der Text, damit er ohne Sprung weiterläuft.
  const zeilen = Array.from({ length: 15 }, () => { let x0 = 9 + Math.floor(z() * 4) * 5; const t = []; for (let j = 0; j < 1 + z() * 2.6 && x0 < 68; j++) { const w = Math.min(5 + z() * 16, 76 - x0); t.push([x0, w, z() < 0.35]); x0 += w + 4; } return t; });
  for (let i = 0; i < 25; i++) for (const [x0, w, h] of zeilen[i % 15]) { const t = `M${x0} ${(8 + i * 4.9333).toFixed(2)}h${w.toFixed(1)}`; if (h) hell += t; else matt += t; }
  return `<svg class="code" viewBox="0 0 80 122" aria-hidden="true"><path d="${matt}" stroke="#fff" stroke-opacity=".42" stroke-width="1.800" stroke-linecap="round"/><path d="${hell}" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/></svg>`;
}

function monitor(x, y, g = 1) {
  const schirm = f => r(3, 3, 80, 48, f, 'rx="1.500"');
  return `<g transform="translate(${x} ${y}) scale(${g})">
    <ellipse class="nur-arbeitet" cx="43" cy="28" rx="96" ry="70" fill="url(#v-schein)"/><ellipse class="nur-fertig" cx="43" cy="28" rx="84" ry="60" fill="url(#v-schein)"/><ellipse class="nur-fehler" cx="43" cy="28" rx="84" ry="60" fill="url(#v-schein-rot)"/>
    ${li('M39 56h8l1 11H38z', 0.5, 1, FLAECHE)}${kasten(27, 66, 32, 3.5, 0.6, FLAECHE, 1.7)}
    ${kasten(0, 0, 86, 54, 0.85, '#050506', 3)}
    <g class="nur-wartet"><circle cx="43" cy="27" r="2" fill="#fff" fill-opacity=".7"/></g>
    <g class="nur-fertig">${schirm('#f4f4f5')}<path d="M34 26.500l6 6 12-13" fill="none" stroke="#0b0b0d" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/><text x="43" y="46" text-anchor="middle" class="schirmtext" fill="#0b0b0d">Fertig</text></g>
    <g class="nur-fehler">${schirm('#2a0d0b')}<path d="M43 13v13M43 32v.2" stroke="#ff5a4d" stroke-width="4" stroke-linecap="round"/><text x="43" y="46" text-anchor="middle" class="schirmtext" fill="#ff8b81">Fehler</text></g>
  </g>`;
}

const blase = (x, y) => `<g transform="translate(${x} ${y})">
  <g class="nur-wartet"><text x="4" y="-8" class="zzz" fill="#fff" fill-opacity=".75">z<tspan dy="-6" font-size="10">z</tspan><tspan dy="-5" font-size="8">z</tspan></text></g>
  <g class="nur-fertig"><circle cx="13" cy="-16" r="10.500" fill="#fff"/><path d="M8.500-16l3.300 3.300 6-6.700" fill="none" stroke="#0b0b0d" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/></g>
  <g class="nur-fehler"><circle cx="13" cy="-16" r="10.500" fill="#ff5a4d"/><path d="M13-21v5.500M13-11v.2" stroke="#150302" stroke-width="2.800" stroke-linecap="round"/></g>
</g>`;

const tastatur = (x, y, g = 1) => `<g transform="translate(${x} ${y}) scale(${g})">${kasten(-21, -4, 42, 8, 0.5, '#0b0b0d', 2.5)}<path d="M-17-1.300h34M-17 1.500h34" stroke="#fff" stroke-opacity=".5" stroke-width="1.300" stroke-dasharray="2.400 1.600"/>${kasten(25, -4, 8, 8, 0.5, '#0b0b0d', 4)}</g>`;
const stuhl = (x, y, g = 1) => `<g transform="translate(${x} ${y}) scale(${g})">${kasten(-27, -46, 54, 74, 0.4, '#101013', 13)}${pu('M-19-37H19M-19 16H19', 0.35, 1, 3.6)}</g>`;

/**
 * Setzt einen Raum aus Ebenen zusammen. Der Raum selbst wird einmal gemalt; Kopf, Augen, Arme, Bildschirmtext und
 * Zeichen liegen als eigene Ebenen darüber und werden nur verschoben. So bleibt die Bewegung auch bei Last flüssig.
 */
function ebenen({ b, h, grund, figur: [x, y, g], schirm: [mx, my, mg], saat, zeichen = '' }, t) {
  const lage = `translate(${x} ${y}) scale(${g})`, e = (klasse, inhalt) => `<svg class="ebene ${klasse}" viewBox="0 0 ${b} ${h}" aria-hidden="true">${inhalt}</svg>`;
  const f = (klasse, inhalt) => e(klasse, `<g transform="${lage}">${inhalt}</g>`), p = n => `${n.toFixed(3)}%`;
  return {
    html: `<svg viewBox="0 0 ${b} ${h}" aria-hidden="true">${grund}</svg>
      <span class="ebene nicken">${f('', t.kopf)}${f('augen-auf', t.augen)}${f('', t.haar)}</span>
      <span class="schirm nur-arbeitet">${code(saat)}</span>
      ${f('arm links', t.links)}${f('arm rechts', t.rechts)}${zeichen && e('schwebt', zeichen)}`,
    // Drehpunkte und Lage des Bildschirms in Prozent des Bildes
    lage: { '--hx': p(((x + 40 * g) / b) * 100), '--hy': p(((y + 57 * g) / h) * 100), '--ay': p(((y + 40 * g) / h) * 100),
      '--sl': p(((mx + 3 * mg) / b) * 100), '--so': p(((my + 3 * mg) / h) * 100), '--sb': p(((80 * mg) / b) * 100), '--sh': p(((48 * mg) / h) * 100) },
  };
}
const rumpf = (t, x, y, g) => `<g transform="translate(${x} ${y}) scale(${g})">${t.rumpf}</g>`;
/** Lampe mit Lichtkegel; bei wartenden Agents ist sie heruntergedreht. */
const lampe = (x, unten, breite) => `<path class="licht" d="M${x - 9} 9h18L${x + breite} ${unten}H${x - breite}Z" fill="url(#v-licht)"/>${li(`M${x} 0V5M${x - 10} 9L${x - 6} 5H${x + 6}L${x + 10} 9Z`, 0.8, 1.1, FLAECHE)}`;
const tisch = (oben, x0, x1, y, tiefe, h) => `<path d="M${oben[0]} ${y}H${oben[1]}L${x1} ${y + tiefe}H${x0}Z" fill="url(#v-tisch)"/>${li(`M${oben[0]} ${y}H${oben[1]}L${x1} ${y + tiefe}H${x0}Z`, 0.75, 1.1)}${r(x0 + 6, y + tiefe, x1 - x0 - 12, h, '#0b0b0d')}${li(`M${x0 + 6} ${y + tiefe}v${h}M${x1 - 6} ${y + tiefe}v${h}`, 0.45)}${pu(`M${x0 + 14} ${y + tiefe + h / 2}H${x1 - 14}`, 0.3, 1.1, 4)}`;

function wandschmuck(rolle, z) {
  const bild = {
    Frontend: `${kasten(100, 14, 36, 27)}${li('M100 20h36M105 26h12v10h-12zM122 26h9M122 30h9M122 34h5', 0.6)}<path d="M104 17h0M107 17h0M110 17h0" stroke="#fff" stroke-width="1.500" stroke-linecap="round"/>`,
    Backend: `${kasten(104, 11, 27, 38)}${[16, 24, 32, 40].map(y => `${kasten(107, y, 21, 5, 0.4, DUNKEL, 1)}<circle cx="124.500" cy="${y + 2.5}" r="1.100" fill="#fff" fill-opacity="${z() < 0.6 ? 1 : 0.35}"/>`).join('')}`,
    Grafik: `${kasten(100, 13, 36, 29)}${li('M103 38l9-12 7 8 4-4 9 8z', 0.6)}<circle cx="124" cy="22" r="3.500" fill="none" stroke="#fff" stroke-opacity=".8"/>`,
    Testing: `${kasten(102, 12, 32, 31)}${[19, 27, 35].map(y => li(`M106 ${y}l2 2 3.500-4M115 ${y}h14`, 0.65)).join('')}`,
    Leveldesign: `${kasten(98, 13, 40, 29)}${pu('M101 34c9-8 13 3 21-5s8-5 13-9', 0.9, 1.6, 3.2)}<circle cx="122" cy="28" r="2" fill="#fff"/>`,
    Sound: `${kasten(100, 14, 36, 27)}${li([0, 1, 2, 3, 4, 5, 6].map(i => { const h = 2 + z() * 8; return `M${105 + i * 4.4} ${27.5 - h}v${h * 2}`; }).join(''), 0.75, 1.6)}`,
    Entwicklung: `${kasten(100, 13, 36, 28)}${li('M111 21l-6 6 6 6M125 21l6 6-6 6M120 19l-4 16', 0.75, 1.4)}`,
  }[rolle];
  return bild ?? `${li('M99 38H138', 0.7, 1.2)}${[0, 1, 2, 3, 4].map(i => kasten(102 + i * 6.4, 20 + (i % 3) * 2, 5, 18 - (i % 3) * 2, 0.55, i % 2 ? '#2c2c31' : DUNKEL, 0.8)).join('')}`;
}

/** Derselbe Wandschmuck als Bild für das 3D-Büro. */
export const schmuckbild = (rolle, id) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="95 8 46 42" width="276" height="252">${wandschmuck(rolle, wuerfel(id + 3))}</svg>`)}`;

export function agentRaum(a) {
  const z = wuerfel(a.id + 3), t = teile(a.aussehen), ort = [26, 26, 1.04];
  return ebenen({ b: 250, h: 168, figur: ort, schirm: [138, 54, 1], saat: a.id, zeichen: blase(94, 40), grund: `
    ${r(0, 0, 250, 168, DUNKEL)}
    <g class="dunkelt">${pu('M18 12H232V120H18ZM18 12L0 0M232 12L250 0M18 120L0 150M232 120L250 150', 0.34, 1.1, 4)}
    <g transform="translate(64 6)">${wandschmuck(a.rolle, z)}</g></g>
    ${lampe(68, 122, 50)}
    ${stuhl(68, 88)}
    ${rumpf(t, ...ort)}
    ${monitor(138, 54)}
    ${tisch([22, 228], 10, 240, 122, 14, 22)}
    ${tastatur(68, 130)}
    ${deko(a.aussehen.deko, 119, 133)}` }, t);
}

function regal(x, y, saat) {
  const z = wuerfel(saat);
  let t = kasten(x, y, 74, 116, 0.55, DUNKEL);
  for (let i = 0; i < 3; i++) {
    const by = y + 38 + i * 36;
    t += li(`M${x} ${by}h74`, 0.55);
    for (let bx = x + 6; bx < x + (i === 1 ? 40 : 60);) { const b = 4 + z() * 4, h = 18 + z() * 11; t += kasten(bx.toFixed(1), (by - h).toFixed(1), b.toFixed(1), h.toFixed(1), 0.4, ['#0b0b0d', '#1c1c20', '#3a3a3f', '#77777d'][Math.floor(z() * 4)], 0.8); bx += b + 0.8; }
  }
  return `${t}${li(`M${x + 49} ${y + 53}h14c0 9-4 11-5 12v5h4v4H${x + 50}v-4h4v-5c-1-1-5-3-5-12z`, 1, 1, '#dcdcdf')}`;
}

export function chefRaum(c, nr) {
  const inhaber = c.rolle === 'inhaber', s = nr * 31 + 5;
  const teppich = [0, 1, 2, 3].map(i => `<ellipse cx="264" cy="206" rx="${232 - i * 30}" ry="${26 - i * 5}" fill="none" stroke="#fff" stroke-opacity="${(0.42 - i * 0.07).toFixed(2)}" stroke-width="1.300" stroke-linecap="round" stroke-dasharray="0 5"/>`).join('');
  const t = teile(c.aussehen), ort = [160, 38, 1.3];
  return ebenen({ b: 520, h: 232, figur: ort, schirm: [284, 90, 0.98], saat: s, grund: `
    ${r(0, 0, 520, 232, DUNKEL)}
    <g class="dunkelt">${pu('M0 166H520', 0.4, 1.2, 4)}${teppich}
    ${fenster(112, 18, 296, 112, s, 4, inhaber)}
    ${inhaber ? regal(20, 48, s) : `${kasten(24, 34, 64, 46)}${li('M31 70l13-18 9 9 7-12 20 21z', 0.65)}<circle cx="70" cy="46" r="4" fill="#fff"/>${li('M20 119H92', 0.6, 1.2)}${deko('buecher', 42, 118)}${deko('kaktus', 72, 118)}`}
    ${pflanze(500, 186, 1.15)}${inhaber ? '' : pflanze(28, 190, 1.25)}</g>
    <ellipse class="licht" cx="464" cy="72" rx="74" ry="68" fill="url(#v-schein)"/>${li('M464 80v92M452 173h24', 0.6, 1.3)}${li('M448 80h32l-7-26h-18z', 0.95, 1, '#ececee')}
    ${stuhl(212, 116, 1.3)}
    ${rumpf(t, ...ort)}
    ${monitor(284, 90, 0.98)}
    ${tisch([118, 410], 98, 430, 162, 18, 32)}
    ${tastatur(212, 171, 1.2)}
    ${deko(c.aussehen.deko, 136, 174)}${r(384, 163, 20, 11, '#dcdcdf', 'rx="1" transform="rotate(-6 394 168)"')}` }, t);
}

export function leitungRaum(a) {
  const z = wuerfel(9);
  let zettel = '';
  for (let sp = 0; sp < 3; sp++) for (let i = 0; i < 3 - (sp === 2 ? 1 : 0); i++) zettel += kasten(38 + sp * 34, 40 + i * 18, 24, 13, 0.6, ['#0b0b0d', '#2c2c31', '#dcdcdf'][Math.floor(z() * 3)], 1.5);
  const ringe = [0, 1, 2].map(i => `<ellipse cx="280" cy="170" rx="${250 - i * 34}" ry="${26 - i * 6}" fill="none" stroke="#fff" stroke-opacity="${(0.36 - i * 0.08).toFixed(2)}" stroke-width="1.200" stroke-linecap="round" stroke-dasharray="0 5"/>`).join('');
  const t = teile(a.aussehen), ort = [180, 30, 1.1];
  return ebenen({ b: 520, h: 186, figur: ort, schirm: [292, 66, 0.9], saat: 501, zeichen: blase(254, 44), grund: `
    ${r(0, 0, 520, 186, DUNKEL)}
    <g class="dunkelt">${pu('M0 136H520', 0.4, 1.2, 4)}${ringe}
    ${kasten(28, 18, 118, 82, 0.65, '#0f0f11', 3)}${li('M38 29h16M72 29h16M106 29h16', 0.8, 1.6)}${pu('M67 24v70M101 24v70', 0.5, 1, 3.2)}${zettel}
    ${fenster(396, 18, 96, 70, 71, 2)}
    ${pflanze(168, 150, 1.05)}${pflanze(500, 160, 1.05)}</g>
    ${lampe(224, 134, 68)}
    ${stuhl(224, 96, 1.12)}
    ${rumpf(t, ...ort)}
    ${monitor(292, 66, 0.9)}
    ${tisch([150, 408], 134, 424, 132, 16, 24)}
    ${tastatur(224, 141, 1.05)}
    ${deko(a.aussehen.deko, 390, 144)}` }, t);
}
