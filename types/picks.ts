import type { Decision, MovieCard } from '@/types/cards';

export type DailyPick = MovieCard & {
  /** 1 to 5. */
  position: number;
  reason: string;
  model?: string | null;
  influences?: Pick<MovieCard, 'tmdbId' | 'title' | 'posterUrl'>[];
  decision: Decision | null;
};

export type PicksResponse =
  /** `date` can be later than the one asked for, when a clock has moved back. */
  | { status: 'ready'; date: string; picks: DailyPick[] }
  /** Nothing yet for this day, and it can be made. */
  | { status: 'none' }
  | { status: 'making' }
  | { status: 'needs_swipes'; remaining: number }
  | { status: 'needs_positive' };
