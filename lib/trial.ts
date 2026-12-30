import { ONBOARDING_TITLES } from './onboarding-titles';
import { isOutboxOp } from './outbox';
import { HOME_PATH } from './routes';
import { SEEN_NEEDED } from './taste-card';
import { ratingsIn } from './trial-taste';
import type { CardAction } from '@/types/cards';
export type TrialSwipe = { opId: string; tmdbId: number; action: CardAction };
const key = 'filmmoo.trial.v1';
const isUnique = (values: unknown[]) => new Set(values).size === values.length;
export function validTrial(value: unknown): value is TrialSwipe[] {
  return (
    Array.isArray(value) &&
    value.length <= ONBOARDING_TITLES.length &&
    isUnique(value.map((v) => v?.tmdbId)) &&
    isUnique(value.map((v) => String(v?.opId).toLowerCase())) &&
    value.every(
      (v) =>
        v &&
        typeof v.opId === 'string' &&
        /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v.opId) &&
        ONBOARDING_TITLES.some((t) => t.tmdbId === v.tmdbId) &&
        isOutboxOp({ kind: 'act', id: v.opId, tmdbId: v.tmdbId, action: v.action }),
    )
  );
}
/** The page to open once a trial is saved: the card it made, if it made one. */
export function afterImport(
  { pathname, href }: Pick<URL, 'pathname' | 'href'>,
  swipes: TrialSwipe[],
  /** What the account holds now: a trial choice can be skipped. */
  { total, rated }: { total: number; rated: number }
) {
  // Anywhere else, the person was on their way to something.
  const hasJustSignedIn = pathname === '/onboarding' || pathname === HOME_PATH;
  if (hasJustSignedIn && ratingsIn(swipes) >= SEEN_NEEDED && rated >= SEEN_NEEDED) return '/library/taste';
  return pathname === '/onboarding' && total >= 5 ? HOME_PATH : href;
}
export function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
export function clearTrial(store: Storage | null) {
  try {
    store?.removeItem(key);
  } catch {}
}
export function readTrial(store: Storage | null, now: number): TrialSwipe[] {
  try {
    const data = JSON.parse(store?.getItem(key) ?? 'null');
    if (data && Number.isFinite(data.at) && now >= data.at && now - data.at < 7 * 86400000 && validTrial(data.swipes))
      return data.swipes;
    clearTrial(store);
  } catch {}
  return [];
}
export function saveTrial(store: Storage | null, swipes: TrialSwipe[], now: number) {
  try {
    const previous = readTrial(store, now);
    const at = previous.length ? JSON.parse(store!.getItem(key)!).at : now;
    store?.setItem(key, JSON.stringify({ at, swipes }));
  } catch {}
}
