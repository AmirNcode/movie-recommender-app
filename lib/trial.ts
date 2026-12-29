import { ONBOARDING_TITLES } from './onboarding-titles';
import { isOutboxOp } from './outbox';
import type { CardAction } from '@/types/cards';
export type TrialSwipe = { opId: string; tmdbId: number; action: CardAction };
const key = 'filmmoo.trial.v1';
export function validTrial(value: unknown): value is TrialSwipe[] {
  return (
    Array.isArray(value) &&
    value.length <= 12 &&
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
