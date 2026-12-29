import type { CardAction, Rating, Score, Verdict } from '@/types/cards';

export function isScore(value: unknown): value is Score {
  return typeof value === 'number' && value >= 1 && value <= 5 && Number.isInteger(value * 2);
}

export function verdict(rating: Rating): Verdict {
  if (typeof rating !== 'number') return rating;
  return rating < 2 ? 'disliked' : rating < 3 ? 'meh' : rating <= 4 ? 'watched' : 'loved';
}

export function category(action: CardAction) {
  return typeof action === 'number' ? verdict(action) : action;
}

export function ratingArgs(action: CardAction) {
  return typeof action === 'number' ? { p_action: verdict(action), p_score: action } : { p_action: action };
}

export const labels = { disliked: 'Disliked', meh: 'Meh', watched: 'Liked', loved: 'Loved' };

export function ratingLabel(rating: Rating) {
  const label = labels[verdict(rating)];
  return typeof rating === 'number' ? label + ' · ' + rating + '/5' : label;
}
