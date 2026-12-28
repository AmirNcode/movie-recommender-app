import { startBackgroundJob } from '../../lib/netlify-cron';

// Nightly at 09:00 UTC.
export default async function schedule() {
  await startBackgroundJob('refresh-pool');
}

export const config = { schedule: '0 9 * * *' };
