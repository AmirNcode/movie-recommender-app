import { useEffect, useState } from 'react';
export function useExtra<T>(path: string) {
  const [value, set] = useState<T | null>();
  useEffect(() => {
    const controller = new AbortController();
    fetch(path, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) })
      .then((r) => (r.ok ? r.json() : null))
      .then(set)
      .catch(() => set(null));
    return () => controller.abort();
  }, [path]);
  return value;
}
export function Trailer({ id }: { id: number }) {
  const result = useExtra<{ trailerKey: string | null }>('/api/movies/' + id + '/trailer');
  if (result === undefined)
    return (
      <div className="aspect-video rounded-button bg-surface motion-safe:animate-pulse" aria-label="Loading trailer" />
    );
  return result?.trailerKey ? (
    <iframe
      title="Trailer"
      allowFullScreen
      className="aspect-video w-full rounded-button"
      src={'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(result.trailerKey)}
    />
  ) : null;
}
