import { cookies } from 'next/headers';
import { NightImport } from '@/components/night/import';
import { TrialImport } from '@/components/trial/trial-import';
import { redirect } from 'next/navigation';
import { AppProviders } from '@/components/app-providers';
import { TabBar } from '@/components/ui/tab-bar';
import { createClient } from '@/lib/supabase/server';

/** The frame around every signed-in screen. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // The proxy sends signed-out visitors away first. This is the second lock.
  if (!user) redirect('/login');

  return (
    <AppProviders userId={user.id}>
      <div className="with-tabs flex min-h-dvh flex-col pb-(--tabs-height)">
        {(await cookies()).has('filmmoo-night') && <NightImport />}
        <TrialImport userId={user.id} />
        {children}
        <TabBar />
      </div>
    </AppProviders>
  );
}
