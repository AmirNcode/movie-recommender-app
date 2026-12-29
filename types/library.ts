export type RecommendationSource = 'recommendation' | 'swipe' | 'watchlist' | 'history' | 'manual';

export type MovieDetail = {
  tmdbId: number;
  title: string;
  year: number;
  director: string;
  genre: string;
  synopsis: string;
  posterUrl?: string;
  recommendationReason?: string | null;
  source?: RecommendationSource | null;
};

export type ProfileDetails = {
  email: string | null;
  name: string | null;
  digestOptIn: boolean;
  /** Whether the user has an active Pro subscription (S14). */
  isPro: boolean;
  billingEnabled: boolean;
  /** Cached Cinema DNA report (S16), when one has been generated. */
  cinemaDna: import('@/lib/cinema-dna').CinemaDna | null;
  /** When the cached Cinema DNA was generated (ISO), or null. */
  dnaGeneratedAt: string | null;
};
