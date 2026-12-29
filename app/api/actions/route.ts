import { asUser } from '@/lib/api';
import { applyOps } from '@/lib/apply-ops';
import { jsonFailure, jsonPrivate, readJson } from '@/lib/http';
import { MAX_BATCH, isOutboxOp, type OutboxOp } from '@/lib/outbox';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValid(op: unknown): op is OutboxOp {
  return isOutboxOp(op) && UUID.test(op.id) && (op.kind !== 'undo' || UUID.test(op.targetId));
}

/**
 * Saves swipes from the outbox: { userId, ops }, answered with { results }.
 * userId is who swiped. It never decides whose account is written to: it only
 * refuses the batch when someone else has signed in to this browser since.
 */
export async function POST(request: Request) {
  const { userId: owner, ops } = (await readJson(request)) ?? {};
  if (typeof owner !== 'string' || !Array.isArray(ops) || ops.length < 1 || ops.length > MAX_BATCH || !ops.every(isValid)) {
    return jsonFailure({ ok: false, code: 'validation', message: 'Those swipes could not be read.' });
  }
  return asUser('applyCardActions', 'Your swipes were not saved.', async ({ userId, client }) => {
    if (userId !== owner) {
      return jsonFailure({ ok: false, code: 'unauthorized', message: 'Someone else is signed in.' });
    }
    return jsonPrivate({ results: await applyOps(client, ops) });
  });
}
