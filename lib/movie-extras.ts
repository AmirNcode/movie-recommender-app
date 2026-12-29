import 'server-only';

import { withAffiliateParams } from '@/lib/affiliate';
import { logger } from '@/lib/logger';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchTrailerKey, fetchWatchProviders } from '@/lib/tmdb';
import type { WatchProvider, WatchProviderCountryData, WatchProviderData } from '@/types/movie';
import type { Json } from '@/types/supabase';

const PROVIDERS_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function connect() {
  const admin = createAdminClient();
  const apiKey = process.env.TMDB_API_KEY;
  if (!admin || !apiKey) throw new Error('The database or TMDB is not configured');
  return { admin, apiKey };
}

/**
 * The YouTube key of a movie's trailer. A stored movie without one counts as
 * having none: the nightly job looks for those. Other movies are looked up.
 */
export async function loadTrailer(tmdbId: number): Promise<string | null> {
  const { admin, apiKey } = connect();
  const { data: stored, error } = await admin
    .from('movies_cache')
    .select('trailer_key')
    .eq('tmdb_movie_id', tmdbId)
    .maybeSingle();
  if (error) logger.warn('TRAILER_CACHE_READ_FAILED', { tmdbId, error: error.message });
  return stored ? stored.trailer_key : fetchTrailerKey(apiKey, tmdbId);
}

/**
 * Where to stream, rent or buy a movie in one country. Kept for a week, and
 * used after that too if TMDB does not answer. Null when nothing is known.
 */
export async function loadProviders(tmdbId: number, country: string): Promise<WatchProviderData | null> {
  const { admin, apiKey } = connect();
  const { data: stored, error } = await admin
    .from('movies_cache')
    .select('watch_providers, watch_providers_fetched_at')
    .eq('tmdb_movie_id', tmdbId)
    .maybeSingle();
  if (error) logger.warn('WATCH_PROVIDERS_CACHE_READ_FAILED', { tmdbId, error: error.message });

  const fetchedAt = stored?.watch_providers_fetched_at ? Date.parse(stored.watch_providers_fetched_at) : 0;
  if (stored?.watch_providers && Date.now() - fetchedAt < PROVIDERS_MAX_AGE_MS) {
    return countryDataFromResults(stored.watch_providers, country);
  }

  const fetched = await fetchWatchProviders(apiKey, tmdbId);
  if (!fetched) {
    logger.warn('WATCH_PROVIDERS_UNAVAILABLE', { tmdbId, usingOld: Boolean(stored?.watch_providers) });
    return stored?.watch_providers ? countryDataFromResults(stored.watch_providers, country) : null;
  }

  const now = new Date().toISOString();
  const { error: updateError } = await admin
    .from('movies_cache')
    .update({ watch_providers: fetched, watch_providers_fetched_at: now, updated_at: now })
    .eq('tmdb_movie_id', tmdbId);
  if (updateError) logger.warn('WATCH_PROVIDERS_CACHE_WRITE_FAILED', { tmdbId, error: updateError.message });
  return countryDataFromResults(fetched, country);
}

/** The viewer's country, from their language setting. US when it says none. */
export function countryFrom(value: string | null): string {
  const fallback = 'US';
  if (!value) return fallback;

  for (const part of value.split(',')) {
    const tag = part.trim().split(';')[0];
    const region = tag?.split('-')[1];
    if (region && /^[A-Za-z]{2}$/.test(region)) return region.toUpperCase();
  }

  return fallback;
}

function isWatchProvider(value: unknown): value is WatchProvider {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.provider_id === 'number' &&
    typeof item.provider_name === 'string' &&
    (typeof item.logo_path === 'string' || item.logo_path === null)
  );
}

function providerList(value: unknown): WatchProvider[] {
  return Array.isArray(value) ? value.filter(isWatchProvider) : [];
}

function countryDataFromResults(results: Json | null, country: string): WatchProviderData | null {
  if (typeof results !== 'object' || results === null || Array.isArray(results)) return null;
  const countryEntry = (results as Record<string, unknown>)[country];
  if (typeof countryEntry !== 'object' || countryEntry === null || Array.isArray(countryEntry)) {
    return {
      country,
      stream: [],
      rent: [],
      buy: [],
    };
  }

  const data = countryEntry as WatchProviderCountryData;
  return {
    country,
    link: typeof data.link === 'string' ? withAffiliateParams(data.link) : undefined,
    stream: providerList(data.flatrate),
    rent: providerList(data.rent),
    buy: providerList(data.buy),
  };
}
