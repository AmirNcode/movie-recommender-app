import { localDate } from '@/lib/local-date';
import type { DailyPick } from '@/types/picks';

/** The position of the next pick to decide on after `from`, starting over at the end. */
export function nextUndecided(picks: DailyPick[], from: number): number | null {
  const open = picks.filter((pick) => pick.decision === null).map((pick) => pick.position);
  return open.find((position) => position > from) ?? open[0] ?? null;
}

/** Whether picks shown for this date are from an earlier day. */
export function isNewDay(shown: string, now: Date): boolean {
  return localDate(now) > shown;
}
