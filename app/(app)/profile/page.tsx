import { getCurrentUserProfile } from '@/actions/library';
import { Account } from '@/components/profile/account';
import { Credits } from '@/components/profile/credits';
import { LogOut } from '@/components/profile/profile';
export const metadata = { title: 'Profile | Filmmoo' };
export default async function ProfilePage() {
  const result = await getCurrentUserProfile();
  return (
    <main className="mx-auto w-full max-w-lg px-4 py-6">
      <h1 className="mb-5 font-title text-5xl">Profile</h1>
      {result.ok ? (
        <Account profile={result.data} />
      ) : (
        <>
          <p>{result.message}</p>
          <LogOut />
        </>
      )}
      <Credits />
    </main>
  );
}
