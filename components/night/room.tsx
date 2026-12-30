'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Crown, Heart, SlidersHorizontal, Users } from 'lucide-react';
import { night } from '@/actions/movie-night';
import { Deck } from '@/components/deck/deck';
import { FilterSheet } from '@/components/filter-sheet';
import { Poster } from '@/components/ui/poster';
import { Sheet } from '@/components/ui/sheet';
import { metaLine } from '@/lib/movie-meta';
import { TMDB_GENRES } from '@/lib/tmdb-genres';
import type { NightCommand, NightView, Room } from '@/types/movie-night';
import { Invite } from './invite';
import { Nickname, primary, secondary } from './setup';

export function NightRoom({ code, nickname }: { code: string; nickname: string }) {
  const [view, setView] = useState<NightView>();
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [readError, setReadError] = useState('');
  const [error, setError] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [saved, setSaved] = useState(false);
  const request = useRef(0);
  const writing = useRef(false);
  const reading = useRef(false);
  const [offline, setOffline] = useState(false);

  const send = useCallback(async (command: NightCommand) => {
    const read = command.kind === 'read';
    if (writing.current || (read && reading.current)) return;
    const id = ++request.current;
    if (read) reading.current = true;
    else {
      writing.current = true;
      setBusy(true);
      setError('');
    }
    try {
      const result = await night(command);
      if (request.current !== id) return;
      setOffline(false);
      if ('error' in result) {
        if (read) setReadError(result.error);
        else setError(result.error);
        return;
      }
      setReadError('');
      if (command.kind === 'save') setSaved(true);
      setSignedIn(result.signedIn);
      setView(result.view);
    } catch {
      if (id === request.current) setOffline(true);
    } finally {
      if (read) reading.current = false;
      else {
        writing.current = false;
        setBusy(false);
      }
    }
  }, []);

  const phase = view?.phase;
  const failedToOpen = !phase && !!readError;
  useEffect(() => {
    if (failedToOpen) return;
    const refresh = () => {
      if (document.visibilityState === 'visible') void send({ kind: 'read', code });
    };
    if (!phase) refresh();
    if (phase === 'invite' || phase === 'ended') return;
    const timer = setInterval(refresh, phase === 'matched' || phase === 'finished' ? 8000 : 2000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [code, failedToOpen, phase, send]);

  const room = view && 'players' in view ? view : null;
  const winner = room?.phase === 'matched' ? room.cards[0] : null;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 pt-[env(safe-area-inset-top)] pb-5">
      <header className="flex min-h-14 items-center justify-between">
        <Link className="py-3 text-muted" href={signedIn ? '/group' : '/'}>← Filmmoo</Link>
        {room?.host ? (
          <button className="min-h-11 px-2 font-semibold" onClick={() => setConfirmEnd(true)}>End night</button>
        ) : <span className="flex items-center gap-2 text-muted"><Users size={18} />Movie Night</span>}
      </header>
      {(error || readError) && <p role="alert" className="rounded-button bg-raised p-3">{error || readError}</p>}
      {offline && <button className={secondary} onClick={() => void send({ kind: 'read', code })}>Connection lost. Refresh</button>}
      {!view && (failedToOpen ? <Link className={secondary} href="/join">Enter another code</Link> : <p role="status">Opening room…</p>)}
      {view?.phase === 'invite' && (
        <form className="my-auto space-y-5 pb-16" onSubmit={(event) => {
          event.preventDefault();
          void send({ kind: 'join', code, nickname: String(new FormData(event.currentTarget).get('nickname')) });
        }}>
          <p className="font-bold tracking-widest text-muted">ROOM {code}</p>
          <h1 className="font-title text-5xl">Join Movie Night</h1>
          <p className="text-muted">Swipe together to pick tonight’s movie. {signedIn ? '' : 'No account needed.'}</p>
          <Nickname defaultValue={nickname} />
          <button disabled={busy} className={primary}>Join room</button>
        </form>
      )}
      {room?.phase === 'lobby' && <Lobby room={room} send={send} busy={busy} />}
      {room?.phase === 'active' && (
        <div className="flex h-[calc(100dvh-106px)] min-h-96 flex-col">
          <p className="mb-3 text-center text-muted">{room.voted < room.total ? room.voted + 1 : room.total} of {room.total} · {room.threshold} yes votes to match</p>
          <Deck movies={room.cards} allowed={new Set(['left','right'])}
            labels={{ left: 'No', right: 'Yes' }}
            onAction={(movie, direction) => void send({ kind: 'vote', code, movie: movie.tmdbId, yes: direction === 'right' })}
            empty={<p className="pt-16 text-center">You’ve voted on every movie. Waiting for the others…</p>} />
        </div>
      )}
      {winner && (
        <section className="space-y-4 text-center">
          <Heart aria-hidden className="mx-auto fill-red text-red" size={36} />
          <h1 className="font-title text-5xl">It’s a match!</h1>
          <Poster movie={winner} priority sizes="200px" className="mx-auto w-48 rounded-card" />
          <div><h2 className="font-title text-4xl">{winner.title}</h2>
            <p className="text-muted">{metaLine(winner)}</p></div>
          <p className="text-pretty text-muted">{winner.synopsis}</p>
          {signedIn && <button className={primary} disabled={busy || saved} onClick={() => void send({ kind: 'save', code })}>
            {saved ? 'Saved to your list' : 'Save to my list'}
          </button>}
        </section>
      )}
      {phase === 'finished' && <section><h1 className="font-title text-4xl">No match tonight</h1>
        <p className="text-muted">Everyone voted. Try another round with different filters.</p></section>}
      {phase === 'ended' && <h1 className="font-title text-4xl">This Movie Night has ended</h1>}
      {(phase === 'finished' || phase === 'matched' || phase === 'ended') && (
        signedIn ? <Link className={secondary} href="/group">Back to Group</Link> :
        <section className="space-y-3 rounded-card bg-surface p-4">
          <h2 className="font-title text-3xl">Keep your picks</h2>
          <p className="text-sm text-muted">Sign up in this browser within 30 days to save your votes and any match. Yes votes and the match go to Want to watch. No votes count as Not for me.</p>
          <Link href="/signup" className={primary}>Create an account</Link>
          <Link className="block py-2 text-center text-muted" href="/">Maybe later</Link>
        </section>
      )}
      <Sheet open={confirmEnd} title="End Movie Night?" onClose={() => setConfirmEnd(false)}>
        <p className="mb-4 text-muted">This closes the room for everyone and expires the invite link.</p>
        <button className={primary} onClick={() => { setConfirmEnd(false); void send({ kind: 'end', code }); }}>End for everyone</button>
      </Sheet>
    </main>
  );
}

function Lobby({ room, busy, send }: { room: Room; busy: boolean; send: (command: NightCommand) => Promise<void> }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const ids = TMDB_GENRES.filter((g) => room.genres.includes(g.name)).map((g) => g.id);
  const details = [...room.ratings, ...room.genres].join(' · ') || 'All movies, including unrated';
  return (
    <>
      <div>
        <h1 className="font-title text-4xl">Movie Night lobby</h1>
        <p className="text-muted">{room.rule === 'everyone' ? 'Everyone must say yes' : 'More than half must say yes'} · {room.threshold} of {room.players.length}</p>
      </div>
      {room.host && <Invite code={room.code} />}
      <section className="space-y-2">
        <h2 className="font-bold">In the room · {room.players.length}/10</h2>
        <ul aria-live="polite" className="flex flex-wrap gap-2">
          {room.players.map((player) => (
            <li key={player.nickname} className="flex max-w-full items-center gap-2 rounded-button bg-surface px-3 py-2 wrap-anywhere">
              {player.host && <Crown size={17} aria-label="Host" className="shrink-0" />}
              {player.nickname}{player.nickname === room.nickname && ' (you)'}
            </li>
          ))}
        </ul>
      </section>
      {room.host ? (
        <>
          <button className={secondary + ' py-3 text-left wrap-anywhere'} onClick={() => setFiltersOpen(true)}>
            <SlidersHorizontal className="shrink-0" size={18} /> {details}
          </button>
          <FilterSheet roomOnly open={filtersOpen} genres={ids} ratings={room.ratings}
            onClose={() => setFiltersOpen(false)}
            onSaved={(genres, ratings) => {
              setFiltersOpen(false);
              void send({ kind: 'configure', code: room.code, genres, ratings });
            }} />
          <button disabled={busy || room.players.length < 2} className={primary}
            onClick={() => void send({ kind: 'start', code: room.code })}>Start Movie Night</button>
          <p className="text-center text-sm text-muted">Wait for everyone to join. Starting locks the player list.</p>
        </>
      ) : (
        <div className="space-y-4 rounded-card bg-surface p-4">
          <p>Host’s filters · {details}</p>
          <p role="status" className="text-muted">Waiting for the host to start…</p>
        </div>
      )}
    </>
  );
}
