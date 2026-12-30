// Namen und Aussehen. Die Herkunft des Namens verschiebt nur Wahrscheinlichkeiten,
// schließt aber nichts aus. Religiöse Merkmale gibt es bewusst nicht zur Auswahl.
type Option = { id: string; label: string; farbe?: string };

export const OPTIONEN = {
  haut: [
    { id: 'h1', label: 'Hautton 1', farbe: '#fbe0cf' }, { id: 'h2', label: 'Hautton 2', farbe: '#f3cbad' },
    { id: 'h3', label: 'Hautton 3', farbe: '#e6b48d' }, { id: 'h4', label: 'Hautton 4', farbe: '#d29a6e' },
    { id: 'h5', label: 'Hautton 5', farbe: '#b67a50' }, { id: 'h6', label: 'Hautton 6', farbe: '#966040' },
    { id: 'h7', label: 'Hautton 7', farbe: '#75482f' }, { id: 'h8', label: 'Hautton 8', farbe: '#563423' },
  ],
  haarfarbe: [
    { id: 'schwarz', label: 'Schwarz', farbe: '#26222a' }, { id: 'dunkelbraun', label: 'Dunkelbraun', farbe: '#46301f' },
    { id: 'braun', label: 'Braun', farbe: '#74492a' }, { id: 'hellbraun', label: 'Hellbraun', farbe: '#a1703f' },
    { id: 'blond', label: 'Blond', farbe: '#dfb768' }, { id: 'rot', label: 'Rot', farbe: '#bf5a2d' },
    { id: 'grau', label: 'Grau', farbe: '#a3a5ac' }, { id: 'weiss', label: 'Weiß', farbe: '#ebe8e2' },
    { id: 'blau', label: 'Blau', farbe: '#3e6be0' }, { id: 'violett', label: 'Violett', farbe: '#8b50d6' },
    { id: 'pink', label: 'Pink', farbe: '#e0589b' }, { id: 'tuerkis', label: 'Türkis', farbe: '#23a08f' },
  ],
  frisur: [
    { id: 'kurz', label: 'Kurz' }, { id: 'scheitel', label: 'Seitenscheitel' }, { id: 'buzz', label: 'Sehr kurz' },
    { id: 'stachel', label: 'Stachelig' }, { id: 'locken', label: 'Locken' }, { id: 'afro', label: 'Afro' },
    { id: 'bob', label: 'Bob' }, { id: 'lang', label: 'Lang' }, { id: 'wellig', label: 'Lang und wellig' },
    { id: 'dutt', label: 'Dutt' }, { id: 'zopf', label: 'Pferdeschwanz' }, { id: 'zoepfe', label: 'Zwei Zöpfe' },
    { id: 'glatze', label: 'Glatze' },
  ],
  augen: [
    { id: 'braun', label: 'Braun', farbe: '#4b2f1f' }, { id: 'gruen', label: 'Grün', farbe: '#3d7a4c' },
    { id: 'blau', label: 'Blau', farbe: '#3a6ea8' }, { id: 'grau', label: 'Grau', farbe: '#5d6a75' },
  ],
  bart: [
    { id: 'ohne', label: 'Ohne' }, { id: 'stoppeln', label: 'Stoppeln' }, { id: 'schnurrbart', label: 'Schnurrbart' },
    { id: 'kinnbart', label: 'Kinnbart' }, { id: 'vollbart', label: 'Vollbart' },
  ],
  brille: [
    { id: 'ohne', label: 'Ohne' }, { id: 'rund', label: 'Rund' }, { id: 'eckig', label: 'Eckig' }, { id: 'sonne', label: 'Sonnenbrille' },
  ],
  kopf: [
    { id: 'ohne', label: 'Nichts' }, { id: 'kopfhoerer', label: 'Kopfhörer' }, { id: 'kappe', label: 'Kappe' }, { id: 'muetze', label: 'Wollmütze' },
  ],
  kleidung: [
    { id: 'pulli', label: 'Pullover' }, { id: 'hoodie', label: 'Hoodie' }, { id: 'hemd', label: 'Hemd' }, { id: 'sakko', label: 'Sakko' },
  ],
  farbe: [
    { id: 'tuerkis', label: 'Türkis', farbe: '#1fae98' }, { id: 'blau', label: 'Blau', farbe: '#3b78e7' },
    { id: 'petrol', label: 'Petrol', farbe: '#24768f' }, { id: 'violett', label: 'Violett', farbe: '#7d3fe0' },
    { id: 'pink', label: 'Pink', farbe: '#dd2f73' }, { id: 'rot', label: 'Rot', farbe: '#d64545' },
    { id: 'orange', label: 'Orange', farbe: '#e5793a' }, { id: 'gelb', label: 'Gelb', farbe: '#e3b84e' },
    { id: 'gruen', label: 'Grün', farbe: '#4c9f4a' }, { id: 'anthrazit', label: 'Anthrazit', farbe: '#3d4759' },
  ],
  deko: [
    { id: 'tasse', label: 'Tasse' }, { id: 'pflanze', label: 'Pflanze' }, { id: 'ente', label: 'Gummiente' },
    { id: 'flasche', label: 'Trinkflasche' }, { id: 'buecher', label: 'Bücher' }, { id: 'kaktus', label: 'Kaktus' },
  ],
} satisfies Record<string, Option[]>;

export type Merkmal = keyof typeof OPTIONEN;
export type Aussehen = Record<Merkmal, string>;

type Haar = Partial<Record<string, number>>;
// Vornamen stehen abwechselnd: überwiegend weiblich, überwiegend männlich. Das steuert nur, ob ein Bart gewürfelt wird.
interface Herkunft { id: string; label: string; vor: string[]; nach: string[]; haut: number[]; haar: Haar; augen: Haar }

const DUNKEL: Haar = { schwarz: 48, dunkelbraun: 34, braun: 12, hellbraun: 4, blond: 1, rot: 1 };
const SCHWARZ: Haar = { schwarz: 72, dunkelbraun: 20, braun: 6, hellbraun: 1, blond: 1 };
const GEMISCHT: Haar = { schwarz: 8, dunkelbraun: 24, braun: 28, hellbraun: 18, blond: 17, rot: 5 };
const HELL: Haar = { schwarz: 5, dunkelbraun: 14, braun: 22, hellbraun: 22, blond: 32, rot: 5 };
const A_BRAUN: Haar = { braun: 88, gruen: 6, grau: 3, blau: 3 };
const A_WARM: Haar = { braun: 70, gruen: 15, grau: 7, blau: 8 };
const A_BUNT: Haar = { braun: 34, gruen: 18, grau: 14, blau: 34 };

export const HERKUENFTE: Herkunft[] = [
  { id: 'deutsch', label: 'Deutsch', vor: ['Jana', 'Lukas', 'Heike', 'Matthias', 'Svenja', 'Jonas', 'Mareike', 'Kai'], nach: ['Brandt', 'Vogel', 'Lindner', 'Kessler', 'Hartwig', 'Seidel', 'Albers', 'Krämer'], haut: [28, 40, 18, 6, 3, 2, 2, 1], haar: GEMISCHT, augen: A_BUNT },
  { id: 'tuerkisch', label: 'Türkisch', vor: ['Elif', 'Emre', 'Selin', 'Kerem', 'Defne', 'Baris', 'Ayla', 'Deniz'], nach: ['Öztürk', 'Yildiz', 'Aydin', 'Demirci', 'Koc', 'Sahin', 'Aksoy', 'Polat'], haut: [8, 26, 32, 22, 8, 2, 1, 1], haar: DUNKEL, augen: A_WARM },
  { id: 'polnisch', label: 'Polnisch', vor: ['Zofia', 'Piotr', 'Ania', 'Marek', 'Kasia', 'Tomek', 'Ola', 'Szymon'], nach: ['Nowicki', 'Wrona', 'Zielinski', 'Kaczmarek', 'Sikora', 'Mazur', 'Wilk', 'Pawlak'], haut: [32, 42, 16, 5, 2, 1, 1, 1], haar: HELL, augen: A_BUNT },
  { id: 'italienisch', label: 'Italienisch', vor: ['Giulia', 'Matteo', 'Chiara', 'Lorenzo', 'Elisa', 'Davide', 'Marta', 'Nicola'], nach: ['Ferrari', 'Conti', 'Marini', 'Greco', 'Rinaldi', 'Costa', 'Fontana', 'Serra'], haut: [10, 32, 32, 16, 5, 2, 2, 1], haar: { schwarz: 26, dunkelbraun: 38, braun: 22, hellbraun: 7, blond: 5, rot: 2 }, augen: A_WARM },
  { id: 'schwedisch', label: 'Schwedisch', vor: ['Astrid', 'Nils', 'Freja', 'Oskar', 'Linnea', 'Axel', 'Saga', 'Elias'], nach: ['Lindqvist', 'Berg', 'Sandberg', 'Ekström', 'Holm', 'Nyström', 'Dahl', 'Forsberg'], haut: [42, 36, 10, 4, 3, 2, 2, 1], haar: HELL, augen: { braun: 20, gruen: 18, grau: 16, blau: 46 } },
  { id: 'griechisch', label: 'Griechisch', vor: ['Eleni', 'Nikos', 'Katerina', 'Yannis', 'Danae', 'Petros', 'Ioanna', 'Alexis'], nach: ['Pappas', 'Georgiou', 'Vlachos', 'Markou', 'Kostas', 'Dimou', 'Samaras', 'Lekkas'], haut: [8, 30, 34, 18, 6, 2, 1, 1], haar: DUNKEL, augen: A_WARM },
  { id: 'persisch', label: 'Persisch', vor: ['Shirin', 'Dariush', 'Parisa', 'Kian', 'Leila', 'Arman', 'Nasrin', 'Omid'], nach: ['Farahani', 'Rostami', 'Karimi', 'Tehrani', 'Moradi', 'Sohrabi', 'Bahrami', 'Azadi'], haut: [6, 24, 34, 24, 8, 2, 1, 1], haar: DUNKEL, augen: A_WARM },
  { id: 'marokkanisch', label: 'Marokkanisch', vor: ['Samira', 'Younes', 'Salma', 'Karim', 'Nadia', 'Idris', 'Hind', 'Reda'], nach: ['Benali', 'El Amrani', 'Tazi', 'Berrada', 'Alaoui', 'Chraibi', 'Bennani', 'Idrissi'], haut: [3, 14, 28, 28, 16, 7, 3, 1], haar: SCHWARZ, augen: A_BRAUN },
  { id: 'nigerianisch', label: 'Nigerianisch', vor: ['Adaeze', 'Chidi', 'Folake', 'Emeka', 'Ngozi', 'Tunde', 'Amara', 'Ikenna'], nach: ['Okafor', 'Adeyemi', 'Eze', 'Balogun', 'Nwosu', 'Obi', 'Afolabi', 'Okoro'], haut: [1, 1, 2, 5, 12, 24, 32, 23], haar: SCHWARZ, augen: A_BRAUN },
  { id: 'aethiopisch', label: 'Äthiopisch', vor: ['Hanna', 'Dawit', 'Selam', 'Yonas', 'Marta', 'Abel', 'Liya', 'Kaleb'], nach: ['Tesfaye', 'Bekele', 'Haile', 'Girma', 'Alemu', 'Tadesse', 'Worku', 'Assefa'], haut: [1, 1, 3, 9, 24, 32, 21, 9], haar: SCHWARZ, augen: A_BRAUN },
  { id: 'indisch', label: 'Indisch', vor: ['Priya', 'Arjun', 'Ananya', 'Rohan', 'Kavya', 'Vikram', 'Meera', 'Nikhil'], nach: ['Sharma', 'Iyer', 'Patel', 'Menon', 'Reddy', 'Das', 'Kulkarni', 'Bose'], haut: [1, 5, 14, 26, 28, 16, 8, 2], haar: SCHWARZ, augen: A_BRAUN },
  { id: 'japanisch', label: 'Japanisch', vor: ['Yuki', 'Haruto', 'Aiko', 'Ren', 'Sakura', 'Daichi', 'Mio', 'Kenta'], nach: ['Tanaka', 'Mori', 'Kobayashi', 'Ishikawa', 'Ueda', 'Hayashi', 'Okada', 'Fujita'], haut: [18, 38, 28, 10, 3, 1, 1, 1], haar: SCHWARZ, augen: A_BRAUN },
  { id: 'koreanisch', label: 'Koreanisch', vor: ['Ji-woo', 'Min-jun', 'Seo-yeon', 'Hyun-woo', 'Ha-eun', 'Do-yun', 'Su-bin', 'Tae-yang'], nach: ['Kang', 'Yoon', 'Han', 'Seo', 'Lim', 'Shin', 'Kwon', 'Bae'], haut: [20, 40, 26, 8, 3, 1, 1, 1], haar: SCHWARZ, augen: A_BRAUN },
  { id: 'vietnamesisch', label: 'Vietnamesisch', vor: ['Linh', 'Minh', 'Thao', 'Quang', 'Mai', 'Tuan', 'Lan', 'Khoa'], nach: ['Nguyen', 'Tran', 'Pham', 'Vu', 'Dang', 'Bui', 'Ngo', 'Duong'], haut: [8, 28, 34, 20, 7, 1, 1, 1], haar: SCHWARZ, augen: A_BRAUN },
  { id: 'brasilianisch', label: 'Brasilianisch', vor: ['Beatriz', 'Thiago', 'Camila', 'Rafael', 'Luana', 'Caio', 'Marina', 'Bruno'], nach: ['Almeida', 'Souza', 'Barbosa', 'Rocha', 'Teixeira', 'Moreira', 'Cardoso', 'Lopes'], haut: [6, 15, 19, 19, 16, 12, 8, 5], haar: { schwarz: 36, dunkelbraun: 30, braun: 20, hellbraun: 7, blond: 5, rot: 2 }, augen: A_WARM },
  { id: 'mexikanisch', label: 'Mexikanisch', vor: ['Ximena', 'Diego', 'Valeria', 'Mateo', 'Lucia', 'Andres', 'Paloma', 'Emilio'], nach: ['Hernandez', 'Vargas', 'Morales', 'Castillo', 'Rios', 'Navarro', 'Salazar', 'Fuentes'], haut: [4, 14, 24, 30, 18, 6, 3, 1], haar: DUNKEL, augen: A_BRAUN },
];

export type Zufall = () => number;

function waehle<T>(eintraege: [T, number][], z: Zufall): T {
  let r = z() * eintraege.reduce((s, [, g]) => s + g, 0);
  for (const [w, g] of eintraege) if ((r -= g) < 0) return w;
  return eintraege[eintraege.length - 1][0];
}
const aus = <T>(l: T[], z: Zufall): T => l[Math.floor(z() * l.length)];
const gewichte = (g: Haar) => Object.entries(g) as [string, number][];

export function zufallsName(herkunft?: string, vergeben = new Set<string>(), z: Zufall = Math.random) {
  for (let i = 0; ; i++) {
    const h = HERKUENFTE.find(x => x.id === herkunft) ?? aus(HERKUENFTE, z);
    const vorname = aus(h.vor, z), nachname = aus(h.nach, z);
    if (!vergeben.has(`${vorname} ${nachname}`) || i > 200) return { vorname, nachname, herkunft: h.id };
  }
}

const bartMoeglich = (vorname?: string) => !HERKUENFTE.some(h => { const i = h.vor.indexOf(vorname ?? ''); return i >= 0 && i % 2 === 0; });

export function zufallsAussehen(herkunft?: string, z: Zufall = Math.random, vorname?: string): Aussehen {
  const h = HERKUENFTE.find(x => x.id === herkunft) ?? aus(HERKUENFTE, z);
  // Naturton, dazu etwas Altersgrau und ab und zu gefärbtes Haar.
  const farbart = z();
  const haarfarbe = farbart < 0.1 ? waehle([['grau', 6], ['weiss', 4]], z)
    : farbart < 0.2 ? aus(['blau', 'violett', 'pink', 'tuerkis', 'rot', 'blond'], z)
      : waehle(gewichte(h.haar), z);
  const bart = !bartMoeglich(vorname) ? 'ohne' : waehle([['ohne', 60], ['stoppeln', 12], ['schnurrbart', 6], ['kinnbart', 8], ['vollbart', 14]], z);
  const kurzeHaare = bart !== 'ohne';
  return {
    haut: waehle(h.haut.map((g, i) => [`h${i + 1}`, g] as [string, number]), z),
    haarfarbe,
    frisur: waehle(OPTIONEN.frisur.map(f => {
      const kurz = ['kurz', 'scheitel', 'buzz', 'stachel', 'locken', 'glatze'].includes(f.id);
      return [f.id, f.id === 'glatze' ? (kurzeHaare ? 3 : 1) : kurzeHaare ? (kurz ? 10 : 2) : 6] as [string, number];
    }), z),
    augen: waehle(gewichte(h.augen), z),
    bart,
    brille: waehle([['ohne', 66], ['rund', 17], ['eckig', 15], ['sonne', 2]], z),
    kopf: waehle([['ohne', 74], ['kopfhoerer', 13], ['kappe', 7], ['muetze', 6]], z),
    kleidung: waehle([['pulli', 34], ['hoodie', 30], ['hemd', 26], ['sakko', 10]], z),
    farbe: aus(OPTIONEN.farbe, z).id,
    deko: aus(OPTIONEN.deko, z).id,
  };
}

/** Lässt nur bekannte Werte durch, damit nichts Fremdes in die Zeichnung gelangt. */
export function pruefeAussehen(w: unknown): Aussehen | null {
  if (!w || typeof w !== 'object') return null;
  const ein = w as Record<string, unknown>;
  const ergebnis = {} as Aussehen;
  for (const m of Object.keys(OPTIONEN) as Merkmal[]) {
    if (!OPTIONEN[m].some(o => o.id === ein[m])) return null;
    ergebnis[m] = ein[m] as string;
  }
  return ergebnis;
}
