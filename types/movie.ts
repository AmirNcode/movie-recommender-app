export type MovieCandidate = {
    /** Canonical TMDB movie ID persisted to Supabase. */
    tmdbId: number;
    mpaRating?: string | null;
    title: string;
    year: number;
    director: string;
    genre: string;
    synopsis: string;
    posterUrl?: string;
};

/** The AI-generated movie recommendation returned by the Gemini model. */
export type Recommendation = {
    title: string;
    year: number;
    director: string;
    genre: string;
    synopsis: string;
    /** A personalized explanation of why the user would enjoy this movie. */
    reason: string;
    /** Optional TMDB movie poster URL to display on the recommendation card. */
    posterUrl?: string;
    /** Optional TMDB movie ID used for watchlist and swipe persistence. */
    tmdbId?: number;
    /** Optional source tag to preserve lineage when reused elsewhere in the UI. */
    source?: 'recommendation';
};

/** A single TMDB/JustWatch watch-provider entry. */
export type WatchProvider = {
    provider_id: number;
    provider_name: string;
    logo_path: string | null;
};

/** Viewer-facing provider groups for one country/region. */
export type WatchProviderCountryData = {
    link?: string;
    flatrate?: WatchProvider[];
    rent?: WatchProvider[];
    buy?: WatchProvider[];
};

/** Normalized watch-provider action payload for the client UI. */
export type WatchProviderData = {
    country: string;
    link?: string;
    stream: WatchProvider[];
    rent: WatchProvider[];
    buy: WatchProvider[];
};
