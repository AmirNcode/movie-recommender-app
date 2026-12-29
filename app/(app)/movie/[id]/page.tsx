import { notFound } from 'next/navigation';
import { Details } from '@/components/movie/details';
import { loadMovieDetails } from '@/lib/movie-details';
import { createClient } from '@/lib/supabase/server';
export default async function Movie({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const movie = await loadMovieDetails(await createClient(), Number(id));
  if (!movie) notFound();
  return <Details key={id} movie={movie} />;
}
