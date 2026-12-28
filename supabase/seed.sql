-- Synthetic movies for the local database. Runs after the migrations on
-- `npm run db:reset`, and never on the live project. Safe to run again.
--
-- An embedding has 1 at its genre's index (0 to 4) and 0.1 at an index of its
-- own, so movies of one genre sit close together and no two are identical.

-- 100 movies in the candidate pool.
insert into public.movies_cache
  (tmdb_movie_id, title, year, director, genre, synopsis, popularity, vote_average, vote_count,
   source_tier, pool_rank, embedding)
select
  900000 + n,
  'Seed Movie ' || lpad(n::text, 3, '0'),
  1970 + n % 55,
  'Seed Director ' || n % 20,
  (array['Action', 'Comedy', 'Drama', 'Horror', 'Science Fiction'])[movie.genre + 1],
  'A made-up movie for testing, number ' || n || '.',
  1000 - n,
  5 + (n % 45) / 10.0,
  1000,
  'mainstream',
  n,
  (
    select ('[' || string_agg(
      case i when movie.genre then '1' when movie.own then '0.1' else '0' end, ',' order by i
    ) || ']')::extensions.vector(768)
    from generate_series(0, 767) as i
  )
from (
  select n, (900000 + n) % 5 as genre, 5 + n as own from generate_series(1, 100) as n
) as movie
on conflict (tmdb_movie_id) do update set
  title = excluded.title, year = excluded.year, director = excluded.director, genre = excluded.genre,
  synopsis = excluded.synopsis, popularity = excluded.popularity, vote_average = excluded.vote_average,
  vote_count = excluded.vote_count, source_tier = excluded.source_tier, pool_rank = excluded.pool_rank,
  embedding = excluded.embedding;

-- The 24 movies in lib/onboarding-titles.ts, outside the pool. Their genres
-- are made up too: they follow the position in that list, not the real movie.
insert into public.movies_cache
  (tmdb_movie_id, title, genre, synopsis, source_tier, pool_rank, embedding)
select
  movie.id,
  movie.title,
  (array['Action', 'Comedy', 'Drama', 'Horror', 'Science Fiction'])[movie.genre + 1],
  'A well-known movie, with made-up details for testing.',
  'mainstream',
  null,
  (
    select ('[' || string_agg(
      case i when movie.genre then '1' when movie.own then '0.1' else '0' end, ',' order by i
    ) || ']')::extensions.vector(768)
    from generate_series(0, 767) as i
  )
from (
  select position % 5 as genre, 105 + position as own, id, title
  from (
    values
      (1, 278, 'The Shawshank Redemption'),
      (2, 155, 'The Dark Knight'),
      (3, 129, 'Spirited Away'),
      (4, 680, 'Pulp Fiction'),
      (5, 597, 'Titanic'),
      (6, 419430, 'Get Out'),
      (7, 157336, 'Interstellar'),
      (8, 194, 'Amelie'),
      (9, 76341, 'Mad Max: Fury Road'),
      (10, 238, 'The Godfather'),
      (11, 496243, 'Parasite'),
      (12, 346698, 'Barbie'),
      (13, 27205, 'Inception'),
      (14, 603, 'The Matrix'),
      (15, 769, 'GoodFellas'),
      (16, 37799, 'The Social Network'),
      (17, 545611, 'Everything Everywhere All at Once'),
      (18, 1417, 'Pan''s Labyrinth'),
      (19, 120467, 'The Grand Budapest Hotel'),
      (20, 329, 'Jurassic Park'),
      (21, 274, 'The Silence of the Lambs'),
      (22, 550, 'Fight Club'),
      (23, 120, 'The Lord of the Rings: The Fellowship of the Ring'),
      (24, 284054, 'Black Panther')
  ) as listed (position, id, title)
) as movie
on conflict (tmdb_movie_id) do update set
  title = excluded.title, genre = excluded.genre, synopsis = excluded.synopsis,
  source_tier = excluded.source_tier, pool_rank = excluded.pool_rank, embedding = excluded.embedding;
