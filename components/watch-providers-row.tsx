'use client';

import Image from 'next/image';
import { Loader2 } from 'lucide-react';
import type { WatchProvider, WatchProviderData } from '@/types/movie';

function providerLogoUrl(path: string | null): string | null {
  return path ? `https://image.tmdb.org/t/p/w45${path}` : null;
}

function ProviderLogo({ provider }: { provider: WatchProvider }) {
  const logoUrl = providerLogoUrl(provider.logo_path);
  if (!logoUrl) {
    return (
      <span className="flex h-7 min-w-7 items-center justify-center rounded bg-raised px-1.5 text-sm font-bold text-muted">
        {provider.provider_name.slice(0, 2).toUpperCase()}
      </span>
    );
  }

  return (
    <Image
      src={logoUrl}
      alt={provider.provider_name}
      width={28}
      height={28}
      className="h-7 w-7 rounded bg-raised object-cover"
    />
  );
}

function ProviderGroup({ label, providers }: { label: string; providers: WatchProvider[] }) {
  if (providers.length === 0) return null;

  return (
    <div className="min-w-0">
      <div className="mb-1 text-sm font-bold uppercase tracking-widest text-muted">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {providers.slice(0, 6).map((provider) => (
          <ProviderLogo key={`${label}-${provider.provider_id}`} provider={provider} />
        ))}
      </div>
    </div>
  );
}

export function WatchProvidersRow({
  providers,
  isLoading,
  error,
}: {
  providers: WatchProviderData | null;
  isLoading: boolean;
  error: string | null;
}) {
  const hasProviders = Boolean(providers && (providers.stream.length || providers.rent.length || providers.buy.length));
  const content = (
    <div className="rounded-button border border-muted/40 bg-surface p-3 transition-colors hover:bg-raised">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold uppercase tracking-widest text-muted">Where to watch</h3>
        <span className="shrink-0 text-sm text-muted">Streaming data by JustWatch</span>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted">
          <Loader2 size={14} className="animate-spin" />
          Loading providers...
        </div>
      ) : error ? (
        <p className="text-sm text-muted">{error}</p>
      ) : hasProviders && providers ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <ProviderGroup label="Stream" providers={providers.stream} />
          <ProviderGroup label="Rent" providers={providers.rent} />
          <ProviderGroup label="Buy" providers={providers.buy} />
        </div>
      ) : (
        <p className="text-sm text-muted">Streaming information unavailable</p>
      )}
    </div>
  );

  if (providers?.link && hasProviders) {
    return (
      <a href={providers.link} target="_blank" rel="noopener noreferrer" className="block">
        {content}
      </a>
    );
  }

  return content;
}
