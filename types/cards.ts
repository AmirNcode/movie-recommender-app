export type Verdict = 'disliked' | 'meh' | 'watched' | 'loved';
export type Score = 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 | 4.5 | 5;
/** Old swipes only have a verdict. New swipes retain every half point. */
export type Rating = Verdict | Score;

export type CardAction = 'want_to_watch' | 'not_interested' | Rating;

/** What a card needs to be drawn. Missing details are null, never placeholder text. */
export type MovieCard = {
  tmdbId: number;
  title: string;
  year: number | null;
  director: string | null;
  mpaRating?: string | null;
  genre: string | null;
  synopsis: string;
  posterUrl: string | null;
};

/** What the person last did with a movie, and the write to undo to reverse it. */
export type Decision = { action: CardAction; opId: string | null };
