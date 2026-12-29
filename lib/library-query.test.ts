import { describe, expect, it } from 'vitest';
import { parseLibraryQuery } from './library-query';

const parse = (query: Record<string, string>) => parseLibraryQuery(new URLSearchParams(query));

describe('parseLibraryQuery', () => {
  it('reads the first page of a list', () => {
    expect(parse({ list: 'seen' })).toEqual({ list: 'seen', search: '', before: null });
  });

  it('reads a search and the place to go on from, down to the microsecond', () => {
    const at = '2026-01-02T03:04:05.678901+00:00';
    expect(parse({ list: 'want', q: '  100% ', beforeAt: at, beforeId: '603' })).toEqual({
      list: 'want',
      search: '100%',
      before: { at, id: 603 },
    });
  });

  it('cuts a very long search short', () => {
    expect(parse({ list: 'want', q: 'a'.repeat(500) })?.search).toHaveLength(100);
  });

  it.each([
    ['no list', {}],
    ['an unknown list', { list: 'dismissed' }],
    ['half a place', { list: 'want', beforeAt: '2026-01-02T03:04:05Z' }],
    ['the other half', { list: 'want', beforeId: '603' }],
    ['a time that is not one', { list: 'want', beforeAt: 'yesterday', beforeId: '603' }],
    ['an impossible date', { list: 'want', beforeAt: '2026-13-45T03:04:05Z', beforeId: '603' }],
    ['an id that is not a number', { list: 'want', beforeAt: '2026-01-02T03:04:05Z', beforeId: '6e2' }],
    ['an id too big for the database', { list: 'want', beforeAt: '2026-01-02T03:04:05Z', beforeId: '99999999999' }],
  ])('refuses %s', (_, query) => {
    expect(parse(query as Record<string, string>)).toBeNull();
  });
});
