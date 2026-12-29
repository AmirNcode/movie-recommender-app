/**
 * Filmmoo — Movie Night (S6): two users swipe a shared deck; the first movie
 * both mark "yes" flips both screens to a match. Realtime on `movie_nights`
 * drives the cross-device transitions (host waiting → active, either side →
 * matched), with a lightweight poll as a fallback.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowLeft, Check, Clapperboard, Heart, Loader2, Users } from 'lucide-react';
import { HOME_PATH } from '@/lib/routes';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/client';
import {
  addMovieNightToWatchlists,
  createMovieNight,
  getMovieNight,
  joinMovieNight,
  voteMovieNight,
} from '@/actions/movie-night';
import { FilterSheet } from '@/components/filter-sheet';
import { useDeck } from '@/components/deck-provider';
import { getPreferences } from '@/actions/preferences';
import { Deck } from '@/components/deck/deck';
import { Providers } from '@/components/movie/providers';
import { MOVIE_NIGHT_CODE_LENGTH } from '@/lib/movie-night';
import type { MovieNightCard, MovieNightStatus } from '@/types/movie-night';

type Phase = 'lobby' | 'waiting' | 'swiping' | 'done' | 'matched' | 'expired';

export default function MovieNightPage() {
  const router = useRouter();
  const deck = useDeck();
  const { genres, ratings, setGenres, setRatings } = deck;
  const [filterError, setFilterError] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  useEffect(() => {
    if (genres !== null) return;
    let active = true;
    void getPreferences().then((result) => {
      if (!active) return;
      if (!result.ok) {
        setFilterError(true);
        return;
      }
      setGenres(result.data.genres);
      setRatings(result.data.ratings);
    }).catch(() => { if (active) setFilterError(true); });
    return () => { active = false; };
  }, [genres, setGenres, setRatings]);

  const [phase, setPhase] = useState<Phase>('lobby');
  const [nightId, setNightId] = useState<string | null>(null);
  const [code, setCode] = useState<string>('');
  const [joinInput, setJoinInput] = useState<string>('');
  const [cards, setCards] = useState<MovieNightCard[]>([]);
  const [index, setIndex] = useState<number>(0);
  const [matched, setMatched] = useState<MovieNightCard | null>(null);
  const [addedToWatchlists, setAddedToWatchlists] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const phaseRef = useRef<Phase>('lobby');
  const cardsRef = useRef<MovieNightCard[]>([]);
  const nightIdRef = useRef<string | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);
  useEffect(() => {
    nightIdRef.current = nightId;
  }, [nightId]);

  const goToMatch = useCallback(async (matchedTmdbId: number | null) => {
    const id = nightIdRef.current;
    let movie = cardsRef.current.find((c) => c.tmdbId === matchedTmdbId) ?? null;
    if (!movie && id) {
      const snapshot = await getMovieNight(id);
      if (snapshot.ok) {
        setCards(snapshot.data.cards);
        movie = snapshot.data.cards.find((c) => c.tmdbId === (matchedTmdbId ?? snapshot.data.matchedTmdbId)) ?? null;
      }
    }
    setMatched(movie);
    setPhase('matched');
  }, []);

  const loadDeck = useCallback(async (id: string) => {
    const snapshot = await getMovieNight(id);
    if (!snapshot.ok) {
      setError(snapshot.message);
      return null;
    }
    setCards(snapshot.data.cards);
    return snapshot.data;
  }, []);

  const subscribe = useCallback(
    (id: string) => {
      // Created here, not during render: this page is prerendered at build
      // time, when the Supabase env vars may be absent (CI). The browser
      // client is a singleton, so repeat calls return the same instance.
      const supabase = createClient();

      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }

      void supabase.auth.getSession().then(({ data }) => {
        if (data.session?.access_token) supabase.realtime.setAuth(data.session.access_token);

        const channel = supabase
          .channel(`movie_night:${id}`)
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'movie_nights', filter: `id=eq.${id}` },
            (payload) => {
              const next = payload.new as { status: MovieNightStatus; matched_tmdb_id: number | null };
              if (next.status === 'matched') {
                void goToMatch(next.matched_tmdb_id);
              } else if (next.status === 'active' && phaseRef.current === 'waiting') {
                void loadDeck(id).then((snap) => {
                  if (snap?.cards.length) setPhase('swiping');
                });
              } else if (next.status === 'expired') {
                setPhase('expired');
              }
            },
          )
          .subscribe();

        channelRef.current = channel;
      });
    },
    [goToMatch, loadDeck],
  );

  // Fallback poll for the cross-device transitions while waiting on the partner,
  // in case a Realtime event is missed.
  useEffect(() => {
    if ((phase !== 'waiting' && phase !== 'done') || !nightId) return;
    const timer = setInterval(async () => {
      const snapshot = await getMovieNight(nightId);
      if (!snapshot.ok) return;
      if (snapshot.data.status === 'matched') {
        void goToMatch(snapshot.data.matchedTmdbId);
      } else if (snapshot.data.status === 'active' && phaseRef.current === 'waiting') {
        setCards(snapshot.data.cards);
        setPhase('swiping');
      } else if (snapshot.data.status === 'expired') {
        setPhase('expired');
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [phase, nightId, goToMatch]);

  // Tear down the Realtime channel on unmount.
  useEffect(() => {
    return () => {
      if (channelRef.current) void createClient().removeChannel(channelRef.current);
    };
  }, []);

  const handleCreate = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await createMovieNight();
      if (!result.ok) {
        if (result.code === 'unauthorized') {
          router.push('/login');
          return;
        }
        setError(result.message);
        return;
      }
      setNightId(result.data.nightId);
      setCode(result.data.code);
      setPhase('waiting');
      subscribe(result.data.nightId);
    } finally {
      setBusy(false);
    }
  }, [router, subscribe]);

  const handleJoin = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await joinMovieNight(joinInput);
      if (!result.ok) {
        if (result.code === 'unauthorized') {
          router.push('/login');
          return;
        }
        setError(result.message);
        return;
      }
      setNightId(result.data.nightId);
      setCode(result.data.code);
      const snap = await loadDeck(result.data.nightId);
      subscribe(result.data.nightId);
      if (snap?.status === 'matched') {
        void goToMatch(snap.matchedTmdbId);
      } else {
        setPhase('swiping');
      }
    } finally {
      setBusy(false);
    }
  }, [joinInput, router, loadDeck, subscribe, goToMatch]);

  const vote = useCallback(
    async (liked: boolean) => {
      const id = nightIdRef.current;
      const current = cardsRef.current[index];
      if (!id || !current) return;

      // Advance optimistically; the vote persists in the background.
      const nextIndex = index + 1;
      setIndex(nextIndex);
      if (nextIndex >= cardsRef.current.length) setPhase('done');

      const result = await voteMovieNight(id, current.tmdbId, liked);
      if (result.ok && result.data.matched) {
        void goToMatch(result.data.matchedTmdbId);
      } else if (!result.ok && result.code === 'unauthorized') {
        router.push('/login');
      }
    },
    [index, goToMatch, router],
  );

  const handleAddBoth = useCallback(async () => {
    const id = nightIdRef.current;
    if (!id) return;
    setBusy(true);
    try {
      const result = await addMovieNightToWatchlists(id);
      if (result.ok) setAddedToWatchlists(true);
      else setError(result.message);
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <div className="min-h-[calc(100dvh-var(--tabs-height))] bg-ground text-ink flex flex-col font-sans">
      <header className="px-5 py-2 flex items-center justify-between">
        <button
          onClick={() => router.push(HOME_PATH)}
          className="min-h-11 flex items-center gap-2 text-muted hover:text-ink transition-colors text-sm"
        >
          <ArrowLeft size={18} />
          <span className="font-sans">Filmmoo</span>
        </button>
        <div className="flex items-center gap-2 text-muted">
          <Users size={18} />
          <span className="font-title font-bold tracking-tight">Movie Night</span>
        </div>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6 pb-8" data-night-id={nightId ?? ''}>
        <AnimatePresence>
          {error && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mb-4 w-full max-w-sm rounded-xl border border-ink bg-ink px-4 py-3 text-sm text-ground"
            >
              {error}
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Lobby ── */}
        {phase === 'lobby' && (
          <div className="w-full max-w-sm flex flex-col items-center gap-8">
            <div className="text-center">
              <Clapperboard className="mx-auto mb-4 text-muted" size={48} />
              <h1 className="text-4xl font-title font-bold mb-2">Watch together</h1>
              <p className="text-muted text-sm">
                Movie Night is for two. Swipe the same deck with a friend. The first movie you both want to watch wins.
              </p>
            </div>

            <div className="w-full space-y-2 text-center">
              <button type="button" disabled={busy || genres === null} className="min-h-12 w-full rounded-button bg-raised px-4 font-bold"
                onClick={() => setFilterOpen(true)}>
                Genres &amp; ratings{ratings.length ? ' · ' + ratings.join(', ') : ''}
                {genres?.length ? ' · ' + genres.length + ' selected genres' : ''}
              </button>
              {filterError && <p role="alert">Couldn’t load filters. Refresh to try again.</p>}
              <p className="text-sm text-muted">Your Swipe filters also apply here. Each movie must match both players’ filters when you join.</p>
              <FilterSheet open={filterOpen} genres={genres ?? []} ratings={ratings}
                onClose={() => setFilterOpen(false)}
                onSaved={(ids, allowed) => {
                  setGenres(ids);
                  setRatings(allowed);
                  setFilterOpen(false);
                  void deck.reload();
                }} />
            </div>

            <button
              onClick={() => void handleCreate()}
              disabled={busy}
              className="w-full py-4 rounded-button bg-red text-ink font-bold tracking-wide hover:bg-raised transition-colors disabled:opacity-60 uppercase text-sm flex items-center justify-center gap-2"
            >
              {busy ? <Loader2 size={18} className="animate-spin" /> : null}
              Start a Movie Night
            </button>

            <div className="w-full flex items-center gap-3 text-muted text-sm font-sans">
              <div className="h-px flex-1 bg-surface" />
              OR JOIN
              <div className="h-px flex-1 bg-surface" />
            </div>

            <div className="w-full flex flex-col gap-3">
              <input
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                aria-label="Movie Night code"
                placeholder="ENTER CODE"
                maxLength={MOVIE_NIGHT_CODE_LENGTH}
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                className="w-full rounded-button bg-surface border border-muted/40 px-4 py-4 text-center text-2xl font-sans tracking-[0.4em] uppercase placeholder:text-muted placeholder:tracking-normal placeholder:text-base focus:outline-none focus:border-muted/40"
              />
              <button
                onClick={() => void handleJoin()}
                disabled={busy || joinInput.trim().length !== MOVIE_NIGHT_CODE_LENGTH}
                className="w-full py-4 rounded-button bg-surface hover:bg-raised transition-colors disabled:opacity-40 disabled:cursor-not-allowed font-bold tracking-wide uppercase text-sm flex items-center justify-center gap-2 border border-muted/40"
              >
                {busy ? <Loader2 size={18} className="animate-spin" /> : null}
                Join
              </button>
            </div>
          </div>
        )}

        {/* ── Host waiting for a guest ── */}
        {phase === 'waiting' && (
          <div className="w-full max-w-sm flex flex-col items-center gap-6 text-center">
            <p className="text-muted text-sm font-sans uppercase tracking-widest">Share this code</p>
            <div
              data-testid="night-code"
              className="text-4xl font-sans font-bold tracking-[0.15em] text-ink bg-surface border border-muted/40 rounded-button px-6 py-8 w-full"
            >
              {code}
            </div>
            <div className="flex items-center gap-2 text-muted text-sm">
              <Loader2 size={16} className="animate-spin" />
              Waiting for your partner to join…
            </div>
          </div>
        )}

        {/* ── Swiping the shared deck ── */}
        {phase === 'swiping' && (
          <div className="flex w-full max-w-md flex-col h-[calc(100dvh-var(--tabs-height)-104px)] min-h-80">
            <p className="pb-2 text-center text-muted">
              {index + 1} of {cards.length}
            </p>
            <Deck
              movies={cards.slice(index, index + 4)}
              allowed={new Set(['left', 'right'])}
              labels={{ left: 'No', right: 'Yes' }}
              onAction={(_, direction) => void vote(direction === 'right')}
              empty={<div className="space-y-4 text-center">
                <p>No movies match both players’ filters and viewing histories.</p>
                <button className="min-h-12 rounded-button bg-raised px-4" onClick={() => {
                  setNightId(null);
                  setPhase('lobby');
                  setFilterOpen(true);
                }}>Review filters</button>
              </div>}
            />
          </div>
        )}
        {/* ── Voted the whole deck, waiting on the partner ── */}
        {phase === 'done' && (
          <div className="w-full max-w-sm flex flex-col items-center gap-4 text-center">
            <Loader2 size={28} className="animate-spin text-muted" />
            <p className="text-muted text-sm">
              You&apos;ve voted on every movie. Waiting for a match with your partner…
            </p>
          </div>
        )}

        {/* ── Match! ── */}
        {phase === 'matched' && (
          <div className="w-full max-w-sm flex flex-col items-center gap-5">
            <div className="text-center">
              <Heart className="mx-auto mb-2 text-muted" size={36} fill="currentColor" />
              <h1 className="text-4xl font-title font-bold">It&apos;s a match!</h1>
              <p className="text-muted text-sm">You both want to watch this tonight.</p>
            </div>

            {matched ? (
              <>
                <div className="w-full rounded-card overflow-hidden border border-muted/40 bg-surface">
                  <div className="relative aspect-[2/3] w-full">
                    {matched.posterUrl && matched.posterUrl.startsWith('https://image.tmdb.org/') ? (
                      // eslint-disable-next-line @next/next/no-img-element -- simple poster, no layout metrics needed here
                      <img
                        src={matched.posterUrl}
                        alt={`${matched.title} poster`}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center">
                        <Clapperboard size={48} className="text-muted" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/30 to-transparent" />
                    <div className="absolute bottom-0 left-0 right-0 p-5">
                      <h2 className="text-4xl font-title font-bold leading-tight">{matched.title}</h2>
                      <p className="text-muted text-sm font-sans">
                        {[matched.year, matched.genre].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="w-full">
                  <Providers id={matched.tmdbId} />
                </div>

                <button
                  onClick={() => void handleAddBoth()}
                  disabled={busy || addedToWatchlists}
                  className="w-full py-4 rounded-button bg-red text-ink font-bold tracking-wide hover:bg-raised transition-colors disabled:opacity-60 uppercase text-sm flex items-center justify-center gap-2"
                >
                  {busy ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : addedToWatchlists ? (
                    <Check size={18} />
                  ) : null}
                  {addedToWatchlists ? 'Added to both watchlists' : 'Add to both watchlists'}
                </button>
              </>
            ) : (
              <Loader2 size={28} className="animate-spin text-muted" />
            )}

            <button
              onClick={() => router.push(HOME_PATH)}
              className="w-full py-3 rounded-button bg-surface hover:bg-raised transition-colors text-sm border border-muted/40"
            >
              Back to Filmmoo
            </button>
          </div>
        )}

        {/* ── Expired ── */}
        {phase === 'expired' && (
          <div className="w-full max-w-sm flex flex-col items-center gap-4 text-center">
            <p className="text-muted text-sm">This movie night has expired.</p>
            <button
              onClick={() => {
                setPhase('lobby');
                setError(null);
                setNightId(null);
                setCards([]);
                setIndex(0);
              }}
              className="px-6 py-3 rounded-button bg-surface hover:bg-raised transition-colors text-sm border border-muted/40"
            >
              Start over
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
