import { notFound } from 'next/navigation';
import { Details } from '@/components/movie/details';
import { loadMovieDetails } from '@/lib/movie-details';
import { parseOrigin } from '@/lib/routes';
import { createClient } from '@/lib/supabase/server';
type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};
export default async function Movie({ params, searchParams }: Props) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const movie = await loadMovieDetails(await createClient(), Number(id));
  if (!movie) notFound();
  const { from, list } = await searchParams;
  return <Details key={id} movie={movie} {...parseOrigin(from, list)} />;
}
