// Kleine Helfer für alles, was nicht zum Chat gehört.
const EIGENSCHAFT = new Set(['value', 'checked', 'selected', 'disabled', 'hidden', 'draggable']);
export function el(art, eig = {}, ...kinder) {
  const e = document.createElement(art);
  for (const [k, w] of Object.entries(eig)) { if (w == null || w === false && !EIGENSCHAFT.has(k)) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), w); else if (k === 'class') e.className = w; else if (EIGENSCHAFT.has(k)) e[k] = w; else e.setAttribute(k, w === true ? '' : w); }
  e.append(...kinder.flat(3).filter(k => k != null && k !== false)); return e;
}
export const monatsname = z => new Date(z).toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
