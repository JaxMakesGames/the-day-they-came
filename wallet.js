// Online Camo Coins. The server decides every balance. To keep it between visits without accounts or a
// database, each player's device holds a copy that only this server can sign: a changed copy is refused.
// Set the WALLET_SECRET environment variable (any long random text) or nothing can be kept.
import crypto from 'node:crypto';
import { CAMOS, newWallet, equipCamo } from './shared/camos.js';

export const SECRET = process.env.WALLET_SECRET || '';
const sign = (body) => crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
export function seal(w) {
  if (!SECRET) return null;
  const body = Buffer.from(JSON.stringify({ v: 1, c: w.coins, o: w.owned, e: w.equipped })).toString('base64url');
  return body + '.' + sign(body);
}
export function open(token) { // null unless this server made it
  if (!SECRET || typeof token !== 'string' || token.length > 4000) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const want = Buffer.from(sign(body)), got = Buffer.from(mac);
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null;
  try {
    const d = JSON.parse(Buffer.from(body, 'base64url').toString());
    const w = { ...newWallet(), coins: Math.max(0, Math.floor(d.c) || 0), owned: CAMOS.map((c) => c.id).filter((id) => d.o?.includes(id)) };
    equipCamo(w, d.e ?? null);
    return w;
  } catch { return null; }
}
export const message = (w, more) => ({ t: 'wallet', coins: w.coins, owned: w.owned, equipped: w.equipped, saved: !!SECRET, token: seal(w) || undefined, ...more });
