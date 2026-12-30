import { NightSetup } from '@/components/night/setup';
import { lastNickname } from '@/lib/last-nickname';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

async function loadSetup() {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) return null;
  const [prefs, rooms, nickname] = await Promise.all([
    client.from('user_preferences').select('genres,mpa_ratings').eq('user_id', user.id).maybeSingle(),
    createAdminClient()?.from('night_rooms').select('code').eq('host_id', user.id)
      .in('phase', ['lobby', 'active']).gt('created_at', new Date(Date.now() - 86400000).toISOString())
      .order('created_at', { ascending: false }).limit(1),
    lastNickname(user.id),
  ]);
  return { prefs, rooms, nickname };
}

export default async function Group() {
  const setup = await loadSetup();
  if (!setup) return null;
  const { prefs, rooms, nickname } = setup;
  if (prefs.error) return <p role="alert">Could not load your filters. Refresh to try again.</p>;
  return <NightSetup initial={{ genres: prefs.data?.genres ?? [], ratings: prefs.data?.mpa_ratings ?? [] }}
    resume={rooms?.data?.[0]?.code ?? null} nickname={nickname} />;
}
