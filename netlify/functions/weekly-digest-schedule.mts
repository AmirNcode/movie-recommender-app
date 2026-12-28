import { startBackgroundJob } from '../../lib/netlify-cron';

// Mondays at 16:00 UTC.
export default async function schedule() {
  await startBackgroundJob('weekly-digest');
}

export const config = { schedule: '0 16 * * 1' };
