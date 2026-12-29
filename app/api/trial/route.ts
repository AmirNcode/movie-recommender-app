import { asUser } from '@/lib/api';
import { readJson, jsonPrivate, jsonFailure } from '@/lib/http';
import { importTrial } from '@/lib/import-trial';
import { validTrial } from '@/lib/trial';
export async function POST(request: Request) {
  const body = await readJson(request);
  const swipes = body?.swipes;
  if (!validTrial(swipes)) return jsonFailure({ ok: false, code: 'validation', message: 'Invalid trial choices.' });
  return asUser('importTrial', 'Could not import trial choices.', async ({ client, userId }) => {
    if (body?.userId && body.userId !== userId)
      return jsonFailure({ ok: false, code: 'unauthorized', message: 'Account changed.' });
    const result = await importTrial(client, swipes);
    return result.ok ? jsonPrivate(result.data) : jsonFailure(result);
  });
}
