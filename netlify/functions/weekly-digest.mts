import { GET } from '../../app/api/cron/weekly-digest/route';
import { runCronRoute } from '../../lib/netlify-cron';

export default async function run(request: Request) {
  await runCronRoute('weekly-digest', () => GET(request));
}

export const config = { background: true };
