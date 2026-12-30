import type { TasteStats } from '@/lib/taste-card';

/** Likes to the right and passes to the left, for each genre. Only for the person themselves. */
export function GenreChart({ genres }: { genres: TasteStats['byGenre'] }) {
  if (genres.length === 0) return null;
  const most = Math.max(...genres.flatMap(({ liked, passed }) => [liked, passed]));
  // Leaves room for the number beside the longest bar.
  const width = (count: number) => `calc((100% - 2.5rem) * ${count / most})`;
  const row = 'grid grid-cols-[6.75rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-0.5 text-sm';

  return (
    <section>
      <h2 className="font-title text-4xl">Likes and passes</h2>
      <p className="mt-1 mb-4 text-[15px] text-muted">Only you can see this. Passes are movies you disliked or swiped away.</p>
      <div aria-hidden className={`${row} mb-3 font-bold`}>
        <span />
        <span className="pr-1.5 text-right text-muted">Passed</span>
        <span className="pl-1.5">Liked</span>
      </div>
      <ul className="grid gap-3">
        {genres.map(({ name, liked, passed }) => (
          <li key={name}>
            <span className="sr-only">
              {name}, {liked} liked, {passed} passed
            </span>
            <span aria-hidden className={row}>
              <span>{name}</span>
              <span className="flex items-center justify-end gap-1.5 text-muted">
                {passed}
                <span className="h-3.5 rounded-l-sm bg-[#8a7772]" style={{ width: width(passed) }} />
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-3.5 rounded-r-sm bg-ink" style={{ width: width(liked) }} />
                {liked}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
