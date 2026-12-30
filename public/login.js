import { Punkte, punkt, scheibe, welle, flug, ausZeichnung } from './punkte.js';
import { einladungscode } from './uebergabe.js';

const formen = [document.getElementById('form'), document.getElementById('einladung')];
document.querySelectorAll('.wechsel').forEach(k => k.addEventListener('click', () => { for (const f of formen) f.hidden = !f.hidden; formen.find(f => !f.hidden).querySelector('input').focus(); }));
if (einladungscode) { document.querySelector('.wechsel').click(); formen[1].elements.code.value = einladungscode; formen[1].elements.passwort.focus(); }
const N = 5200, w = new Punkte(document.getElementById('wolke'), { anzahl: N, groesse: 2.3, streu: 90 });

// ---------------------------------------------------------------- Bilder aus Punkten, jeweils 640 × 520
const linie = (g, breite, ...punkte) => { g.lineWidth = breite; g.beginPath(); punkte.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y)); g.stroke(); };
const bogen = (g, breite, ...a) => { g.lineWidth = breite; g.beginPath(); g.ellipse(...a); g.stroke(); };

function stadt(g) {
  // Rheinturm
  linie(g, 3, [418, 30], [418, 92]); linie(g, 2.5, [409, 150], [405, 404]); linie(g, 2.5, [427, 150], [431, 404]);
  g.lineWidth = 2.5; g.beginPath(); g.moveTo(409, 98); g.lineTo(427, 98); g.lineTo(431, 112); g.lineTo(448, 122); g.lineTo(446, 136); g.lineTo(427, 152); g.lineTo(409, 152); g.lineTo(390, 136); g.lineTo(388, 122); g.lineTo(405, 112); g.closePath(); g.stroke();
  linie(g, 1.5, [389, 129], [447, 129]); for (let y = 170; y < 400; y += 12) g.fillRect(417, y, 2.5, 2.5);
  // Rheinkniebrücke
  linie(g, 2.5, [0, 384], [392, 384]); linie(g, 3, [112, 214], [112, 404]);
  for (let i = 1; i <= 6; i++) { linie(g, 1.2, [112, 214 + i * 9], [112 - i * 18, 384]); linie(g, 1.2, [112, 214 + i * 9], [112 + i * 40, 384]); }
  // Gehry-Bauten und Häuser am Hafen
  for (const [x, h, k] of [[462, 122, 9], [506, 96, -8], [548, 142, 8], [592, 84, -7]]) {
    g.lineWidth = 2; g.beginPath(); g.moveTo(x, 404); g.bezierCurveTo(x + k, 404 - h * .4, x - k, 404 - h * .7, x + k * .5, 404 - h); g.lineTo(x + 34, 404 - h + k); g.bezierCurveTo(x + 34 - k, 404 - h * .6, x + 34 + k, 404 - h * .3, x + 34, 404); g.stroke();
    for (let y = 404 - h + 18; y < 396; y += 15) for (let q = x + 8; q < x + 30; q += 9) g.fillRect(q, y, 3, 4);
  }
  linie(g, 2.5, [0, 404], [640, 404]);
  for (let i = 0; i < 6; i++) { g.globalAlpha = .5 - i * .07; for (let x = (i * 23) % 40; x < 640; x += 46) linie(g, 1.4, [x, 418 + i * 13], [x + 24 - i * 2, 418 + i * 13]); }
  g.globalAlpha = 1;
}
function arbeitsplatz(g) {
  bogen(g, 3, 214, 178, 45, 52, 0, 0, 7); // Kopf
  g.lineWidth = 3; g.beginPath(); g.moveTo(166, 172); g.bezierCurveTo(156, 98, 272, 98, 262, 172); g.bezierCurveTo(256, 150, 240, 146, 226, 134); g.bezierCurveTo(206, 152, 176, 146, 166, 172); g.stroke();
  g.beginPath(); g.moveTo(112, 384); g.bezierCurveTo(108, 268, 150, 246, 214, 246); g.bezierCurveTo(278, 246, 320, 268, 316, 384); g.stroke();
  linie(g, 2, [184, 249], [214, 288], [244, 249]);
  g.fillRect(196, 178, 6, 7); g.fillRect(228, 178, 6, 7); linie(g, 2, [203, 206], [214, 209], [225, 206]);
  g.lineWidth = 3; g.strokeRect(362, 214, 182, 118); linie(g, 3, [453, 332], [453, 376]); linie(g, 3, [416, 378], [490, 378]);
  [[60, 20, 48], [84, 60], [44, 34, 22], [70, 26], [30, 54, 20], [90]].forEach((z, i) => { let x = 380 + (i % 3) * 8; for (const b of z) { linie(g, 2.5, [x, 234 + i * 16], [x + b * .8, 234 + i * 16]); x += b * .8 + 10; } });
  linie(g, 4, [40, 386], [600, 386]); linie(g, 2, [70, 386], [70, 500]); linie(g, 2, [570, 386], [570, 500]);
  linie(g, 2, [330, 0], [330, 54]); linie(g, 3, [300, 74], [312, 54], [348, 54], [360, 74], [300, 74]);
  g.globalAlpha = .35; for (let i = 0; i < 9; i++) linie(g, 1, [304 + i * 6.5, 82], [120 + i * 52, 380]); g.globalAlpha = 1;
}
function schriftzug(g) {
  g.font = '800 214px Overpass, "Segoe UI", sans-serif'; g.textAlign = 'center'; g.letterSpacing = '-9px';
  g.fillText('Büro', 306, 338);
}

const ZEIT = 1.7, STAND = 5200;
let i = 0, uhr, gehtRein = false;
const breit = () => innerWidth > 860;
if (w.ok) {
  w.beiGroesse = () => {
    const b = breit();
    w.masz = b ? Math.min(1, w.breite * .5 / 640, w.hoehe / 640) : Math.min(.5, w.breite / 700);
    w.mitte = b ? [w.breite * .22, 0] : [0, -w.hoehe / 2 + Math.max(130, w.hoehe * .2)];
  };
  w.beiGroesse();
  const szenen = await document.fonts.load('800 40px Overpass').catch(() => {}).then(() => [
    { form: scheibe(N, 235), licht: [0, 0] },
    { form: ausZeichnung(N, 640, 520, arbeitsplatz), licht: [10, -190] },
    { form: welle(N, { links: -620, rechts: 760 }), licht: [130, -120] },
    { form: ausZeichnung(N, 640, 520, stadt), licht: [98, -236] },
    { form: ausZeichnung(N, 640, 520, schriftzug), licht: [236, 66] },
  ]);
  const weiter = (dauer = ZEIT, mehr) => {
    const s = szenen[i++ % szenen.length];
    w.zu(s.form, { dauer, ...mehr }); w.fuehre(...s.licht, dauer);
    clearTimeout(uhr);
    uhr = setTimeout(weiter, STAND + dauer * 1000);
  };
  w.zu(punkt(N), { dauer: .01 }); w.fuehre(0, 0, .01);
  if (!gehtRein) uhr = setTimeout(() => weiter(1.9, { reihe: true }), 450);
}

// ---------------------------------------------------------------- Anmelden
const hinein = () => {
  gehtRein = true;
  clearTimeout(uhr);
  document.body.classList.add('geht');
  if (w.ok) { w.zu(flug(N, 1500), { dauer: .9 }); w.fuehre(0, 0, .5); }
  setTimeout(() => location.replace('/'), w.ok && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 620 : 0);
};
for (const form of formen) form.addEventListener('submit', async e => {
  e.preventDefault();
  const knopf = form.querySelector('button'), fehler = form.querySelector('.fehlertext'), daten = Object.fromEntries(new FormData(form)), neu = form.id === 'einladung';
  knopf.disabled = true;
  fehler.textContent = '';
  try {
    if (neu && daten.passwort !== daten.nochmal) throw 'Die beiden Passwörter sind verschieden.';
    const a = await fetch(neu ? '/api/einloesen' : '/api/login', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(daten),
    }), d = await a.json();
    if (a.ok && neu) {
      const h = document.createElement('p'), k = document.createElement('button');
      h.textContent = `Fertig. Dein Anmeldename ist „${d.name}“. Merk ihn dir für das nächste Mal, zusammen mit deinem Passwort.`;
      k.className = 'knopf haupt'; k.type = 'button'; k.textContent = 'Ins Büro'; k.addEventListener('click', hinein);
      form.replaceChildren(form.querySelector('h1'), h, k); k.focus();
      return;
    }
    if (a.ok) return hinein();
    fehler.textContent = d.fehler;
  } catch (x) { fehler.textContent = typeof x === 'string' ? x : 'Das Büro ist gerade nicht erreichbar.'; }
  form.animate([0, -7, 6, -4, 2, 0].map(x => ({ transform: `translateX(${x}px)` })), { duration: 380, easing: 'ease-out' });
  knopf.disabled = false;
});
