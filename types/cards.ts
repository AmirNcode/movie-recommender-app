export type Rating = 'disliked' | 'watched' | 'loved';

export type CardAction = 'want_to_watch' | 'not_interested' | Rating;

/** What a card needs to be drawn. Missing details are null, never placeholder text. */
export type MovieCard = {
  tmdbId: number;
  title: string;
  year: number | null;
  director: string | null;
  genre: string | null;
  synopsis: string;
  posterUrl: string | null;
};

/** What the person last did with a movie, and the write to undo to reverse it. */
export type Decision = { action: CardAction; opId: string | null };
