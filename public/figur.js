// Zeichnet die Figuren als SVG. Eingesetzt werden nur Farben aus der festen Auswahlliste.
// Im Büro erscheinen sie in Grautönen, nur beim Bearbeiten in Farbe.
let optionen = {}, bunt = false;
const grau = hex => {
  const n = parseInt(hex.slice(1), 16), l = (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255;
  const v = Math.round(30 + 212 * l).toString(16).padStart(2, '0');
  return `#${v}${v}${v}`;
};
export const setzeOptionen = o => { optionen = o; };
const farbe = (merkmal, id) => { const f = optionen[merkmal]?.find(o => o.id === id)?.farbe ?? '#888888'; return bunt ? f : grau(f); };

/** Farbe eines Merkmals, wie sie im Büro erscheint. Für das 3D-Büro. */
export const grauton = (merkmal, id) => farbe(merkmal, id);

export function abdunkeln(hex, anteil) {
  const n = parseInt(hex.slice(1), 16);
  const k = v => Math.round(Math.max(0, Math.min(255, anteil > 0 ? v * (1 - anteil) : v + (255 - v) * -anteil))).toString(16).padStart(2, '0');
  return `#${k(n >> 16)}${k((n >> 8) & 255)}${k(n & 255)}`;
}
const kreise = (liste, f) => liste.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`).join('');

const KAPPE = 'M20.5 37 C17 13 63 13 59.5 37 C57 30 51 26.5 40 26.5 C29 26.5 23 30 20.5 37Z';
const MITTE = 'M19.5 43 C14.5 12 65.5 12 60.5 43 C59 33 51 28.5 41 22 C31 28.5 21 33 19.5 43Z';
const SEITE = 'M20 40 C15 12 64 11 60.5 39 C58 32 54 28 49 25 C42 32 28 33 24 31 C22 33 21 36 20 40Z';

// [hinter dem Kopf, vor dem Kopf]
const FRISUR = {
  kurz: f => ['', `<path d="${KAPPE}" fill="${f}"/>`],
  scheitel: f => ['', `<path d="${SEITE}" fill="${f}"/>`],
  buzz: f => ['', `<path d="M21.5 34 C20 15 60 15 58.5 34 C55 27 48 25 40 25 C32 25 25 27 21.5 34Z" fill="${f}" opacity=".72"/>`],
  stachel: f => ['', `<path d="M20 36 L18 25 L25 25 L25 15 L33 20 L38 10 L43 19 L51 13 L52 22 L61 20 L59 29 L60 36 C56 29 49 27 40 27 C31 27 24 29 20 36Z" fill="${f}" stroke="${f}" stroke-width="2" stroke-linejoin="round"/>`],
  locken: f => ['', kreise([[21, 34, 6], [23, 26, 7], [30, 20, 7.5], [39, 17, 8], [48, 19, 7.5], [56, 25, 7], [59, 33, 6], [34, 24, 6], [46, 25, 6]], f)],
  afro: f => [kreise([[40, 29, 25], [19, 34, 10], [61, 34, 10]], f), `<path d="${KAPPE}" fill="${f}"/>`],
  bob: f => [`<path d="M17 36 C14 10 66 10 63 36 L64 56 C64 61 58 61 56 58 L24 58 C22 61 16 61 16 56Z" fill="${f}"/>`, `<path d="M20 38 C17 14 63 14 60 38 L58 34 C50 32 30 32 22 34Z" fill="${f}"/>`],
  lang: f => [`<path d="M17 38 C13 9 67 9 63 38 L66 82 C60 88 52 86 50 80 L30 80 C28 86 20 88 14 82Z" fill="${f}"/>`, `<path d="${MITTE}" fill="${f}"/>`],
  wellig: f => [`<path d="M17 36 C12 9 68 9 63 36 C70 44 62 52 67 60 C71 68 64 72 66 80 C58 88 52 84 50 78 L30 78 C28 84 22 88 14 80 C16 72 9 68 13 60 C18 52 10 44 17 36Z" fill="${f}"/>`, `<path d="${SEITE}" fill="${f}"/>`],
  dutt: f => [`<circle cx="40" cy="12" r="8.5" fill="${f}"/>`, `<path d="${KAPPE}" fill="${f}"/>`],
  zopf: f => [`<path d="M54 20 C72 16 74 40 68 62 C66 68 61 66 62 60 C64 44 62 34 52 30Z" fill="${f}"/>`, `<path d="${KAPPE}" fill="${f}"/>`],
  zoepfe: f => [kreise([[18, 48, 6], [16, 57, 6], [15, 66, 5.5], [15, 74, 4.5], [62, 48, 6], [64, 57, 6], [65, 66, 5.5], [65, 74, 4.5]], f), `<path d="${MITTE}" fill="${f}"/>`],
  glatze: () => ['', '<path d="M28 25 C32 21 38 20 42 21" stroke="#fff" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round" fill="none"/>'],
};

const BART = {
  ohne: () => '',
  stoppeln: f => `<path d="M22 43 C23 60 57 60 58 43 C55 50 48 49 40 49 C32 49 25 50 22 43Z" fill="${f}" opacity=".28"/>`,
  schnurrbart: f => `<path d="M31 48.5 C34 44.5 38 45 40 46.5 C42 45 46 44.5 49 48.5 C45 49.5 42 49 40 48 C38 49 35 49.5 31 48.5Z" fill="${f}"/>`,
  kinnbart: f => `<path d="M33 53 C36 52 44 52 47 53 C47 61 33 61 33 53Z" fill="${f}"/>`,
  vollbart: f => `<path d="M21 40 C21 66 59 66 59 40 C57 46 50 45.5 40 45.5 C30 45.5 23 46 21 40Z" fill="${f}"/>`,
};

const BRILLE = {
  ohne: () => '',
  rund: () => '<g fill="#fff" fill-opacity=".14" stroke="#1d2430" stroke-width="1.7"><circle cx="32" cy="40" r="6.6"/><circle cx="48" cy="40" r="6.6"/><path d="M38.6 39.5h2.8M25.4 39L21 38M54.6 39l4.400-1" fill="none"/></g>',
  eckig: () => '<g fill="#fff" fill-opacity=".14" stroke="#1d2430" stroke-width="1.9"><rect x="25" y="34.500" width="13" height="10.500" rx="2.500"/><rect x="42" y="34.500" width="13" height="10.500" rx="2.500"/><path d="M38 38.500h4M25 38l-4-1M55 38l4-1" fill="none"/></g>',
  sonne: () => '<g fill="#18202c" stroke="#0e141d" stroke-width="1.400"><path d="M24.500 35h14v5c0 7-14 7-14 0zM41.500 35h14v5c0 7-14 7-14 0z"/><path d="M38 36.500h4M24.500 37l-4-1M55.500 37l4-1" fill="none"/><path d="M28 37.500l4 0M45 37.500l4 0" stroke="#6f8bab"/></g>',
};

function kopfbedeckung(art, f) {
  const d = abdunkeln(f, 0.28);
  if (art === 'kopfhoerer') return `<path d="M19 40 C14 8 66 8 61 40" fill="none" stroke="#5c5c62" stroke-width="4"/><rect x="14.500" y="34" width="8" height="14" rx="4" fill="${f}"/><rect x="57.500" y="34" width="8" height="14" rx="4" fill="${f}"/>`;
  if (art === 'kappe') return `<path d="M19.500 31 C17 9 63 9 60.500 31Z" fill="${d}"/><path d="M18 30 C28 26 52 26 66 31 C68 34 64 35 60 34 C48 30.500 30 31 19 34 C16 34 16 31 18 30Z" fill="${abdunkeln(d, 0.25)}"/><circle cx="40" cy="14.500" r="2" fill="${f}"/>`;
  if (art === 'muetze') return `<path d="M19 32 C15 6 65 6 61 32Z" fill="${d}"/><rect x="17.500" y="26" width="45" height="8" rx="4" fill="${f}"/><path d="M25 27v6M32 27v6M40 27v6M48 27v6M55 27v6" stroke="${d}" stroke-width="1.200"/>`;
  return '';
}

function oberteil(art, f) {
  const d = abdunkeln(f, 0.2), rumpf = `<path d="M14 108 C13 80 24 65 40 65 C56 65 67 80 66 108Z" fill="${f}"/>`;
  if (art === 'hoodie') return `<path d="M22 72 C20 56 60 56 58 72 C52 80 28 80 22 72Z" fill="${d}"/>${rumpf}<path d="M29 67 C33 76 47 76 51 67" fill="none" stroke="${d}" stroke-width="4" stroke-linecap="round"/><path d="M36 74v11M44 74v9" stroke="#fff" stroke-opacity=".75" stroke-width="1.500" stroke-linecap="round"/>`;
  if (art === 'hemd') return `${rumpf}<path d="M33 65 L40 74 L47 65 L52 69 L44 80 L40 75 L36 80 L28 69Z" fill="${abdunkeln(f, -0.35)}"/><path d="M40 76v32" stroke="${d}" stroke-width="1.300"/>${kreise([[40, 84, 1.200], [40, 93, 1.200]], d)}`;
  if (art === 'sakko') return `${rumpf}<path d="M32 65 L40 94 L48 65Z" fill="#f2f4f7"/><path d="M38 70h4l1.500 15-3.500 6-3.500-6z" fill="${d}"/><path d="M31 65 L40 96 L26 80Z M49 65 L40 96 L54 80Z" fill="${d}"/>`;
  return `${rumpf}<path d="M30 67 C34 74 46 74 50 67" fill="none" stroke="${d}" stroke-width="3.500" stroke-linecap="round"/>`;
}

/** Die Figur in Teilen, damit sich im Raum nur bewegt, was sich bewegen soll. */
export function teile(a) {
  const haut = farbe('haut', a.haut), haar = farbe('haarfarbe', a.haarfarbe), kleid = farbe('farbe', a.farbe), auge = farbe('augen', a.augen);
  const [hinten, vorn] = (FRISUR[a.frisur] ?? FRISUR.kurz)(haar);
  const mitHut = a.kopf === 'kappe' || a.kopf === 'muetze';
  const braue = abdunkeln(haar, 0.15), schatten = abdunkeln(haut, 0.16), lid = abdunkeln(haut, 0.55), mund = abdunkeln(haut, 0.6), arm = abdunkeln(kleid, 0.1);
  return {
    rumpf: `${mitHut && a.frisur === 'dutt' ? '' : hinten}
      ${oberteil(a.kleidung, kleid)}
      <path d="M34 53h12v10c0 7-12 7-12 0z" fill="${schatten}"/>`,
    kopf: `<circle cx="21" cy="41" r="4" fill="${schatten}"/><circle cx="59" cy="41" r="4" fill="${schatten}"/>
      <rect x="21" y="19" width="38" height="40" rx="19" fill="${haut}"/>
      ${bunt ? '<ellipse cx="28" cy="47" rx="3.500" ry="2.200" fill="#e0564f" opacity=".16"/><ellipse cx="52" cy="47" rx="3.500" ry="2.200" fill="#e0564f" opacity=".16"/>' : ''}
      ${(BART[a.bart] ?? BART.ohne)(haar)}
      <path class="augen-zu" d="M28.500 40.500q3.500 3 7 0M44.500 40.500q3.500 3 7 0" fill="none" stroke="${lid}" stroke-width="1.700" stroke-linecap="round"/>
      <path d="M28 34q4-2.500 7.500-.5M44.500 33.500q3.500-2 7.500.5" fill="none" stroke="${braue}" stroke-width="1.900" stroke-linecap="round"/>
      <path d="M39 44.500q1.200 1 2.400 0" fill="none" stroke="${schatten}" stroke-width="1.700" stroke-linecap="round"/>
      <path class="mund-ruhig" d="M36 51q4 2.200 8 0" fill="none" stroke="${mund}" stroke-width="1.700" stroke-linecap="round"/>
      <path class="mund-froh" d="M34.500 49.500q5.500 7.500 11 0z" fill="#fff" stroke="${mund}" stroke-width="1.300" stroke-linejoin="round"/>
      <path class="mund-sorge" d="M36 53q4-3.600 8 0" fill="none" stroke="${mund}" stroke-width="1.700" stroke-linecap="round"/>`,
    augen: `<ellipse cx="32" cy="40" rx="2.700" ry="3.300" fill="${auge}"/><ellipse cx="48" cy="40" rx="2.700" ry="3.300" fill="${auge}"/><circle cx="33" cy="38.800" r=".9" fill="#fff"/><circle cx="49" cy="38.800" r=".9" fill="#fff"/>`,
    haar: `${mitHut && ['locken', 'stachel', 'afro'].includes(a.frisur) ? '' : vorn}${(BRILLE[a.brille] ?? BRILLE.ohne)()}${kopfbedeckung(a.kopf, kleid)}`,
    links: `<path d="M19 82 C12 92 15 101 27 102" fill="none" stroke="${arm}" stroke-width="9" stroke-linecap="round"/><circle cx="30" cy="102" r="5" fill="${haut}"/>`,
    rechts: `<path d="M61 82 C68 92 65 101 53 102" fill="none" stroke="${arm}" stroke-width="9" stroke-linecap="round"/><circle cx="50" cy="102" r="5" fill="${haut}"/>`,
  };
}
const koerper = a => { const t = teile(a); return t.rumpf + t.kopf + t.augen + t.haar; };
const arme = a => { const t = teile(a); return t.links + t.rechts; };
export const kopfbild = (a, klasse = '') =>
  `<svg class="kopfbild ${klasse}" viewBox="4 0 72 72" data-status="ruhig" aria-hidden="true">${koerper(a)}</svg>`;

export function ganzesBild(a) {
  bunt = true;
  try { return `<svg class="ganzbild" viewBox="0 -4 80 114" data-status="fertig" role="img" aria-label="Vorschau der Figur">${koerper(a)}${arme(a)}</svg>`; } finally { bunt = false; }
}

/** Als eigenständige Bilddatei, ohne die Teile, die sonst das CSS ausblendet. */
export const bilddatei = a => {
  const teile = koerper(a).replace(/<path class="(augen-zu|mund-froh|mund-sorge)"[^>]*\/>/g, '');
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="4 2 72 72" width="288" height="288">${teile}</svg>`)}`;
};
