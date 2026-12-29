import { asUser } from '@/lib/api';
import { applyOps } from '@/lib/apply-ops';
import { jsonFailure, jsonPrivate, readJson } from '@/lib/http';
import { MAX_BATCH, isOutboxOp, type OutboxOp } from '@/lib/outbox';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValid(op: unknown): op is OutboxOp {
  return isOutboxOp(op) && UUID.test(op.id) && (op.kind !== 'undo' || UUID.test(op.targetId));
}

/** Saves swipes from the outbox: { ops }, answered with { results }. */
export async function POST(request: Request) {
  const ops = (await readJson(request))?.ops;
  if (!Array.isArray(ops) || ops.length < 1 || ops.length > MAX_BATCH || !ops.every(isValid)) {
    return jsonFailure({ ok: false, code: 'validation', message: 'Those swipes could not be read.' });
  }
  return asUser('applyCardActions', 'Your swipes were not saved.', async ({ client }) =>
    jsonPrivate({ results: await applyOps(client, ops) })
  );
}
