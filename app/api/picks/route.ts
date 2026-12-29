import { asUser } from '@/lib/api';
import { jsonFailure, jsonPrivate, readJson } from '@/lib/http';
import { isAcceptableDate } from '@/lib/local-date';
import { loadPicks } from '@/lib/recommendations/daily-picks';
import { makePicks } from '@/lib/recommendations/make-picks';

const FAILED = 'Your picks did not load. Try again.';

// Making a set waits up to 20 seconds for the AI.
export const maxDuration = 60;

function badRequest() {
  return jsonFailure({ ok: false, code: 'validation', message: FAILED });
}

/** Today's picks, if made: ?date=YYYY-MM-DD. Never makes them, so preloading is free. */
export async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get('date') ?? '';
  if (!isAcceptableDate(date, new Date())) return badRequest();
  return asUser('getPicks', FAILED, async ({ userId }) => jsonPrivate(await loadPicks(userId, date)));
}

/** Makes today's picks: { date }. */
export async function POST(request: Request) {
  const date = (await readJson(request))?.date;
  if (typeof date !== 'string' || !isAcceptableDate(date, new Date())) return badRequest();
  return asUser('makePicks', FAILED, async ({ userId }) => jsonPrivate(await makePicks(userId, date)));
}
