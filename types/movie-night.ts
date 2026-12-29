import type { MovieCard } from '@/types/cards';

export type Rule = 'everyone' | 'majority';
export type Filters = { genres: number[]; ratings: string[] };
export type NightCommand =
  | ({ kind: 'create'; nickname: string; rule: Rule } & Filters)
  | ({ kind: 'configure'; code: string } & Filters)
  | { kind: 'join'; code: string; nickname: string }
  | { kind: 'read' | 'start' | 'end' | 'save'; code: string }
  | { kind: 'vote'; code: string; movie: number; yes: boolean };

export type Room = {
  phase: 'lobby' | 'active' | 'matched' | 'finished';
  code: string;
  nickname: string;
  host: boolean;
  players: { nickname: string; host: boolean }[];
  rule: Rule;
  threshold: number;
  genres: string[];
  ratings: string[];
  cards: MovieCard[];
  voted: number;
  total: number;
};
export type NightView = Room | { phase: 'invite' } | { phase: 'ended' };
export type NightResult = { error: string } | { view: NightView; signedIn: boolean };
