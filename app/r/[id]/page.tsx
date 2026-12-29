import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Film } from 'lucide-react';
import { getSharedRecommendation } from '@/lib/shared-recommendation';

type PageProps = { params: Promise<{ id: string }> };

/** Trims a reason to a social-preview-friendly length. */
function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, max - 1).trimEnd()}…`;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const rec = await getSharedRecommendation(id);
  if (!rec) return { title: 'Recommendation not found | Filmmoo' };

  if (rec.kind === 'dna' && rec.dna) {
    const title = `My Cinema DNA: ${rec.dna.archetype}`;
    const description = truncate(rec.dna.headline, 160);
    return {
      title: `${title} | Filmmoo`,
      description,
      openGraph: {
        title,
        description,
        type: 'website',
        images: [{ url: `/r/${rec.id}/opengraph-image` }],
      },
      twitter: {
        card: 'summary_large_image',
        title,
        description,
        images: [`/r/${rec.id}/opengraph-image`],
      },
    };
  }

  const yearSuffix = rec.year ? ` (${rec.year})` : '';
  const title = `Watch ${rec.title}${yearSuffix}`;
  const description = rec.reason
    ? truncate(rec.reason, 160)
    : `A movie Filmmoo recommends for you.`;

  return {
    title: `${title} | Filmmoo`,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      images: [{ url: `/r/${rec.id}/opengraph-image` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [`/r/${rec.id}/opengraph-image`],
    },
  };
}

export default async function SharedRecommendationPage({ params }: PageProps) {
  const { id } = await params;
  const rec = await getSharedRecommendation(id);
  if (!rec) notFound();

  if (rec.kind === 'dna' && rec.dna) {
    const dna = rec.dna;
    return (
      <main className="min-h-screen bg-ground px-6 py-16 text-ink">
        <div className="mx-auto max-w-2xl space-y-8 text-center">
          <p className="font-sans text-sm uppercase tracking-[0.22em] text-amber-300">Cinema DNA</p>
          <h1 className="font-title text-4xl font-bold leading-tight tracking-tight md:text-5xl">{dna.archetype}</h1>
          <p className="text-lg italic leading-relaxed text-muted">{dna.headline}</p>

          <div className="flex flex-wrap items-center justify-center gap-2">
            {dna.traits.map((trait) => (
              <span
                key={trait}
                className="rounded-full border border-muted/40 bg-surface px-4 py-2 text-sm text-muted"
              >
                {trait}
              </span>
            ))}
          </div>

          <div className="grid gap-4 text-left sm:grid-cols-2">
            <div className="rounded-button border border-muted/40 bg-surface p-5">
              <h2 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted">Guilty pleasure</h2>
              <p className="text-sm text-muted">{dna.guilty_pleasure}</p>
            </div>
            <div className="rounded-button border border-muted/40 bg-surface p-5">
              <h2 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-muted">Blind spot</h2>
              <p className="text-sm text-muted">{dna.blind_spot}</p>
            </div>
          </div>

          <div className="pt-2">
            <Link
              href="/signup"
              className="inline-flex h-12 items-center justify-center rounded-button bg-surface px-8 text-sm font-bold uppercase tracking-wide text-black transition-colors hover:bg-raised"
            >
              Discover your Cinema DNA → Sign up
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const yearSuffix = rec.year ? ` · ${rec.year}` : '';

  return (
    <main className="min-h-screen bg-ground px-6 py-16 text-ink">
      <div className="mx-auto flex max-w-3xl flex-col items-center gap-10 md:flex-row md:items-start">
        <div className="relative aspect-[2/3] w-52 shrink-0 overflow-hidden rounded-card border border-muted/40 bg-surface shadow-[0_0_40px_rgba(0,0,0,0.8)]">
          {rec.posterUrl ? (
            <Image
              src={rec.posterUrl}
              alt={`${rec.title} poster`}
              fill
              className="object-cover"
              sizes="208px"
              priority
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Film size={48} className="text-muted" />
            </div>
          )}
        </div>

        <div className="flex-1 space-y-6 text-center md:text-left">
          <p className="font-sans text-sm uppercase tracking-[0.22em] text-muted">Filmmoo recommends</p>
          <h1 className="font-title text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            {rec.title}
            <span className="text-muted">{yearSuffix}</span>
          </h1>

          {rec.reason ? (
            <div className="space-y-2">
              <h2 className="text-[10px] font-bold uppercase tracking-widest text-muted">Why you&apos;ll love it</h2>
              <p className="text-base italic leading-relaxed text-muted">{rec.reason}</p>
            </div>
          ) : null}

          <div className="pt-2">
            <Link
              href="/signup"
              className="inline-flex h-12 items-center justify-center rounded-button bg-surface px-8 text-sm font-bold uppercase tracking-wide text-black transition-colors hover:bg-raised"
            >
              Get your own recommendation → Sign up
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
