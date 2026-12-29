import { describe, expect, it } from 'vitest';
import { failureStatus, isSameOrigin, jsonFailure, jsonPrivate } from './http';

const post = (headers: Record<string, string>) =>
  new Request('http://internal:8888/api/actions', { method: 'POST', headers });

describe('isSameOrigin', () => {
  it('accepts the page it was served to', () => {
    expect(isSameOrigin(post({ origin: 'https://filmmoo.test', host: 'filmmoo.test' }))).toBe(true);
  });
  it('goes by the public address behind a proxy', () => {
    const headers = { origin: 'https://filmmoo.test', host: 'internal:8888', 'x-forwarded-host': 'filmmoo.test' };
    expect(isSameOrigin(post(headers))).toBe(true);
  });
  it.each([
    ['another site', { origin: 'https://evil.test', host: 'filmmoo.test' }],
    ['another port', { origin: 'http://localhost:4000', host: 'localhost:3000' }],
    ['a hidden origin', { origin: 'null', host: 'filmmoo.test' }],
    ['no origin', { host: 'filmmoo.test' }],
  ])('refuses %s', (_, headers) => {
    expect(isSameOrigin(post(headers as Record<string, string>))).toBe(false);
  });
});

it.each([
  ['unauthorized', 401],
  ['validation', 400],
  ['rate_limited', 429],
  ['load_failed', 500],
  ['save_failed', 500],
] as const)('answers %s with %i', (code, status) => expect(failureStatus(code)).toBe(status));

it('keeps personal answers out of shared caches', async () => {
  const response = jsonPrivate({ a: 1 });
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(await response.json()).toEqual({ a: 1 });
});

it('says when to try again', async () => {
  const response = jsonFailure({ ok: false, code: 'rate_limited', message: 'Slow down.', retryAfter: 7 });
  expect(response.status).toBe(429);
  expect(response.headers.get('retry-after')).toBe('7');
  expect(await response.json()).toEqual({ code: 'rate_limited', message: 'Slow down.' });
});
