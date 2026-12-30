import { expect, it } from 'vitest';
import { parseCardName, suggestCardName } from './card-name';

it.each([
  ['Popcorn', 'Popcorn'],
  ['  Pop   corn \n', 'Pop corn'],
  ['Zoë 🍿', 'Zoë 🍿'],
  ['', null],
  ['   ', null],
  ['a\u0000b\u202Ec', 'abc'],
  ['x'.repeat(24), 'x'.repeat(24)],
])('reads %j as %j', (text, name) => expect(parseCardName(text)).toEqual({ ok: true, name }));

it.each([
  ['x'.repeat(25), 'Use at most 24 characters.'],
  ['sam@example.com', 'A card name cannot contain @.'],
  ['＠sam', 'A card name cannot contain @.'],
  [5, 'That name could not be read.'],
])('refuses %j', (text, message) => expect(parseCardName(text)).toEqual({ ok: false, message }));

it('suggests a nickname only when it is allowed as it is', () => {
  expect(suggestCardName('Popcorn')).toBe('Popcorn');
  expect(suggestCardName('sam@example.com')).toBeNull();
  expect(suggestCardName('')).toBeNull();
});
