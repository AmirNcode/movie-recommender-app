import { GET } from '../../app/api/cron/refresh-pool/route';
import { runCronRoute } from '../../lib/netlify-cron';

export default async function run(request: Request) {
  await runCronRoute('refresh-pool', () => GET(request));
}

export const config = { background: true };
