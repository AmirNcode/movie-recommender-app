import { useExtra } from './trailer';
import { WatchProvidersRow } from '@/components/watch-providers-row';
import type { WatchProviderData } from '@/types/movie';
export function Providers({ id }: { id: number }) {
  const result = useExtra<{ providers: WatchProviderData | null }>('/api/movies/' + id + '/providers');
  return <WatchProvidersRow providers={result?.providers ?? null} isLoading={result === undefined} error={null} />;
}
