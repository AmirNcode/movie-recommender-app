import { MAX_CARD_NAME } from '@/lib/taste-card';

/** Control characters, and those that turn the direction of text around. */
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

type ParsedName = { ok: true; name: string | null } | { ok: false; message: string };

/** The public name on a shared card. Empty means none. */
export function parseCardName(value: unknown): ParsedName {
  if (typeof value !== 'string') return { ok: false, message: 'That name could not be read.' };
  const name = value.replace(INVISIBLE, '').replace(/\s+/g, ' ').trim();
  // Someone may paste an email address, or have used one as a nickname.
  if (/[@＠﹫]/.test(name)) return { ok: false, message: 'A card name cannot contain @.' };
  if (name.length > MAX_CARD_NAME) return { ok: false, message: `Use at most ${MAX_CARD_NAME} characters.` };
  return { ok: true, name: name || null };
}

/** A nickname to start from, or null when it could not be a card name. */
export function suggestCardName(nickname: string): string | null {
  const parsed = parseCardName(nickname);
  return parsed.ok ? parsed.name : null;
}
