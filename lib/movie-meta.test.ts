import { expect, it } from 'vitest';
import { metaLine } from './movie-meta';

it.each([
  [{ year: 1995, director: 'Michael Mann' }, '1995, Michael Mann'],
  [{ year: 1995, director: null }, '1995'],
  [{ year: null, director: 'Michael Mann' }, 'Michael Mann'],
  [{ year: null, director: null }, ''],
])('%j reads %j', (movie, line) => expect(metaLine(movie)).toBe(line));
