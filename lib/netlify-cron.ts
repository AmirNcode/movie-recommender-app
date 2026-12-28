import { logger } from '@/lib/logger';

/**
 * Netlify cron plumbing. Scheduled functions stop after 30s and the cron jobs
 * can need minutes, so each `*-schedule` function only starts a background
 * function (15 min limit), which runs the matching /api/cron route handler.
 */

/** Starts a background function. Netlify answers 202 before it runs. */
export async function startBackgroundJob(name: string): Promise<void> {
  const secret = process.env.CRON_SECRET;
  const siteUrl = process.env.URL;
  if (!secret || !siteUrl) {
    throw new Error(`Cannot start ${name}: CRON_SECRET or URL is not set`);
  }

  const response = await fetch(new URL(`/.netlify/functions/${name}`, siteUrl), {
    method: 'POST',
    headers: { authorization: `Bearer ${secret}` },
  });
  if (!response.ok) {
    throw new Error(`Cannot start ${name}: HTTP ${response.status}`);
  }
}

/**
 * Runs a cron route handler, which does its own CRON_SECRET check. Failures are
 * logged, not thrown: Netlify retries failed background functions, and a retry
 * of the digest would email people twice.
 */
export async function runCronRoute(
  name: string,
  handler: () => Promise<Response>
): Promise<void> {
  try {
    const response = await handler();
    if (!response.ok) logger.error('CRON_JOB_FAILED', { name, status: response.status });
  } catch (error) {
    logger.error('CRON_JOB_FAILED', { name, error: String(error) });
  }
}
