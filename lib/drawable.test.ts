import { expect, it } from 'vitest';
import { isDrawable } from './drawable';

it.each(['Sam’s taste', 'Amélie', 'Łódź', 'Dvořák', 'Ünal Şahin', '“M*A*S*H” – 1970…'])('can draw %s', (text) =>
  expect(isDrawable(text)).toBe(true)
);
it.each(['七人の侍', 'Popcorn 🍿', 'Сталкер', 'Phở', 'a\u200Db', 'e\u0302'])('cannot draw %s', (text) =>
  expect(isDrawable(text)).toBe(false)
);
