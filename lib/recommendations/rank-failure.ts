export class RankTimeout extends Error {
  override name = 'RankTimeout';
}

/**
 * What went wrong with the AI, for the log. The message is left out on purpose:
 * it can quote the prompt, which lists what the person watched.
 */
export function rankFailure(error: unknown): { kind: string; errorName: string; status?: number } {
  const errorName = error instanceof Error ? error.name : 'unknown';
  if (error instanceof RankTimeout) return { kind: 'timeout', errorName };
  if (error instanceof SyntaxError) return { kind: 'bad_answer', errorName };
  const status = error instanceof Error && 'status' in error ? error.status : undefined;
  return typeof status === 'number' ? { kind: 'http', errorName, status } : { kind: 'other', errorName };
}
