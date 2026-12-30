// „Büro öffnen“ und „Meine Anmeldedaten“ geben dem Browser hinter dem # etwas mit: den Spielordner dieses PCs oder einen Einladungscode.
// Was hinter dem # steht, schickt der Browser nie an den Server. Danach verschwindet es aus der Adresszeile.
const teile = new URLSearchParams(location.hash.slice(1)), ordner = teile.get('spiel') ?? '';
export const einladungscode = teile.get('einladung') ?? '';
if (/^[A-Za-z]:\\[^<>"|?*\u0000-\u001f]{1,240}$/.test(ordner) && !ordner.split('\\').includes('..')) localStorage.setItem('spielordner', ordner);
if (teile.has('spiel') || teile.has('einladung')) history.replaceState(null, '', location.pathname);
export const spielordner = () => localStorage.getItem('spielordner') ?? '';
