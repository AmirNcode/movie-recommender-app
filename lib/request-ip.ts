import { headers } from 'next/headers';

export async function getClientIp(): Promise<string> {
  const headersList = await headers();

  // Set by Netlify itself. The forwarded headers below can be sent by the
  // client, which would let it dodge IP rate limits.
  const netlifyIp = headersList.get('x-nf-client-connection-ip')?.trim();
  if (netlifyIp) return netlifyIp;

  const forwarded = headersList.get('x-vercel-forwarded-for') ?? headersList.get('x-forwarded-for');
  if (!forwarded) return '127.0.0.1';
  return forwarded.split(',')[0]?.trim() || '127.0.0.1';
}
