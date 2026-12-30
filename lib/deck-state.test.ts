import { describe, expect, it } from 'vitest';
import type { MovieCard } from '@/types/cards';
import { addMovies, changeElsewhere, decide, dropSwipe, emptyDeck, fresh, undoLast } from './deck-state';

const movie = (tmdbId: number): MovieCard => ({
  tmdbId,
  title: `Movie ${tmdbId}`,
  year: null,
  director: null,
  genre: null,
  synopsis: '',
  posterUrl: null,
});
const ids = (deck: { movies: MovieCard[] }) => deck.movies.map((item) => item.tmdbId);
const deckOf = (...numbers: number[]) => addMovies(emptyDeck, numbers.map(movie), new Set());

describe('addMovies', () => {
  it('adds only what is new', () => {
    expect(ids(addMovies(deckOf(1, 2), [2, 3, 3, 4].map(movie), new Set()))).toEqual([1, 2, 3, 4]);
  });
  it('leaves out movies with an unsaved swipe, and ones decided on since', () => {
    const deck = decide(deckOf(1, 2), movie(1), 'op-1');
    // The server answered before it had heard of the swipe on 1.
    expect(ids(addMovies(deck, [1, 2, 3, 4].map(movie), new Set([3])))).toEqual([2, 4]);
  });
});

describe('decide and undo', () => {
  it('takes the movie off, wherever it is in the deck', () => {
    expect(ids(decide(deckOf(1, 2, 3), movie(2), 'op'))).toEqual([1, 3]);
  });
  it('puts movies back newest first', () => {
    let deck = decide(decide(deckOf(1, 2, 3), movie(1), 'op-1'), movie(2), 'op-2');
    let undone = undoLast(deck);
    expect(undone?.opId).toBe('op-2');
    deck = undone!.deck;
    expect(ids(deck)).toEqual([2, 3]);
    undone = undoLast(deck);
    expect(undone?.opId).toBe('op-1');
    expect(ids(undone!.deck)).toEqual([1, 2, 3]);
    expect(undoLast(undone!.deck)).toBeNull();
  });
  it('can put a movie back that was never in the deck, once', () => {
    const undone = undoLast(decide(deckOf(1), movie(9), 'op'));
    expect(ids(addMovies(undone!.deck, [movie(9)], new Set()))).toEqual([9, 1]);
  });
  it('forgets one swipe that was reversed elsewhere, so the movie can come back', () => {
    const deck = dropSwipe(decide(decide(deckOf(1, 2, 3), movie(1), 'op-1'), movie(2), 'op-2'), 'op-1');
    expect(ids(deck)).toEqual([3]);
    expect(undoLast(deck)?.opId).toBe('op-2');
    expect(ids(addMovies(deck, [movie(1), movie(2)], new Set()))).toEqual([3, 1]);
  });
});

it('keeps library and pick actions out of Swipe undo and stale refills', () => {
  const swiped = decide(decide(deckOf(1, 2, 3), movie(1), 'a'), movie(2), 'b');
  const edited = changeElsewhere(changeElsewhere(swiped, movie(2), 'rerate'), movie(3), 'pick');
  expect(undoLast(edited)?.opId).toBe('a');
  expect(ids(addMovies(edited, [movie(2), movie(3)], new Set()))).toEqual([]);
  const reset = changeElsewhere(dropSwipe(edited, 'pick'), movie(2), null);
  expect(ids(addMovies(reset, [movie(2), movie(3)], new Set()))).toEqual([2, 3]);
});

it('leaves out what was decided before the deck took over the movies that came with the page', () => {
  expect(fresh(decide(emptyDeck, movie(1), 'a'), [1, 2].map(movie)).map((item) => item.tmdbId)).toEqual([2]);
});
