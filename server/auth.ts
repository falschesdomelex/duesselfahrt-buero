// Passwörter, Einmalcodes (TOTP, RFC 6238), Sitzungen und Anmeldesperre.
import { createHash, createHmac, randomBytes, randomInt, scryptSync, timingSafeEqual } from 'node:crypto';

const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPasswort(passwort: string): string {
  const salz = randomBytes(16);
  return `scrypt$${salz.toString('base64url')}$${scryptSync(passwort.normalize('NFKC'), salz, 32, SCRYPT).toString('base64url')}`;
}

export function pruefePasswort(passwort: string, gespeichert: string): boolean {
  const [art, salz, hash] = gespeichert.split('$');
  if (art !== 'scrypt' || !salz || !hash) return false;
  const soll = Buffer.from(hash, 'base64url');
  const ist = scryptSync(passwort.normalize('NFKC'), Buffer.from(salz, 'base64url'), soll.length, SCRYPT);
  return timingSafeEqual(soll, ist);
}

// Wird bei unbekannten Konten geprüft, damit die Antwortzeit nichts verrät.
export const LEERER_HASH = hashPasswort(randomBytes(18).toString('base64url'));

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function neuesTotpGeheimnis(): string {
  return Array.from({ length: 32 }, () => BASE32[randomInt(32)]).join('');
}

function base32(text: string): Buffer {
  let bits = 0, wert = 0;
  const aus: number[] = [];
  for (const z of text.toUpperCase().replace(/[^A-Z2-7]/g, '')) {
    wert = (wert << 5) | BASE32.indexOf(z);
    bits += 5;
    if (bits >= 8) { bits -= 8; aus.push((wert >> bits) & 255); wert &= (1 << bits) - 1; }
  }
  return Buffer.from(aus);
}

export function totp(geheimnis: string, schritt: number, stellen = 6): string {
  const zaehler = Buffer.alloc(8);
  zaehler.writeBigUInt64BE(BigInt(schritt));
  const h = createHmac('sha1', base32(geheimnis)).update(zaehler).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 10 ** stellen).padStart(stellen, '0');
}

/** Gibt den benutzten Zeitschritt zurück oder null. Bereits benutzte Schritte gelten nicht erneut. */
export function pruefeTotp(geheimnis: string, code: string, letzterSchritt = 0, jetzt = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const mitte = Math.floor(jetzt / 30000);
  for (const s of [mitte, mitte - 1, mitte + 1]) {
    if (s > letzterSchritt && timingSafeEqual(Buffer.from(totp(geheimnis, s)), Buffer.from(code))) return s;
  }
  return null;
}

export const neuesToken = () => randomBytes(32).toString('base64url');
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

/** Nach fünf Fehlversuchen wächst die Wartezeit von 30 Sekunden bis auf 15 Minuten. */
export class Anmeldesperre {
  private versuche = new Map<string, { fehler: number; bis: number; zuletzt: number }>();

  wartezeit(schluessel: string, jetzt = Date.now()): number {
    return Math.max(0, Math.ceil(((this.versuche.get(schluessel)?.bis ?? 0) - jetzt) / 1000));
  }
  fehlschlag(schluessel: string, jetzt = Date.now()) {
    if (this.versuche.size > 5000) {
      for (const [k, v] of this.versuche) if (jetzt - v.zuletzt > 3600_000) this.versuche.delete(k);
    }
    const alt = this.versuche.get(schluessel);
    const fehler = (alt && jetzt - alt.zuletzt < 3600_000 ? alt.fehler : 0) + 1;
    const bis = fehler < 5 ? 0 : jetzt + Math.min(900_000, 30_000 * 2 ** (fehler - 5));
    this.versuche.set(schluessel, { fehler, bis, zuletzt: jetzt });
  }
  erfolg(schluessel: string) { this.versuche.delete(schluessel); }
}
