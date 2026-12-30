import 'server-only';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import { CARD, TasteCardView, smallPoster } from '@/components/taste/taste-card';
import { SLOGAN } from '@/lib/brand';
import { isDrawable } from '@/lib/drawable';
import type { TasteCard } from '@/lib/taste-card';

const POSTER_TIMEOUT_MS = 3000;
const TEXT = 'Sofia Sans';
const TITLE = 'Sofia Sans Extra Condensed';

const loadFonts = () =>
  Promise.all([
    readFile(join(process.cwd(), 'assets/SofiaSans-Bold.ttf')),
    readFile(join(process.cwd(), 'assets/SofiaSansExtraCondensed-ExtraBold.ttf')),
  ]);

/** A poster as a data address, or null, so that a missing one never costs us the picture. */
async function loadPoster(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(POSTER_TIMEOUT_MS) });
    if (!response.ok) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    const start = bytes.toString('hex', 0, 3);
    const type = start === 'ffd8ff' ? 'jpeg' : start === '89504e' ? 'png' : null;
    return type && `data:image/${type};base64,${bytes.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Leaves out what our fonts cannot draw, so that no text is sent elsewhere. */
function drawable(card: TasteCard): TasteCard {
  const keep = (text: string | null) => (text !== null && isDrawable(text) ? text : null);
  return {
    ...card,
    name: keep(card.name),
    director: keep(card.director),
    loved: card.loved.map((movie) => ({ ...movie, title: keep(movie.title) ?? '' })),
  };
}

/** The card as a PNG: `wide` for link previews, `card` to save or send. */
export async function tasteImage(original: TasteCard, shape: 'wide' | 'card'): Promise<Response> {
  const known = drawable(original);
  const [fonts, ...pictures] = await Promise.all([
    loadFonts(),
    ...known.loved.map((movie) => loadPoster(smallPoster(movie.posterUrl))),
  ]);
  // Only drawing it shows whether a poster is whole. Titles do when one is not.
  const png = await draw(known, shape, fonts, pictures).catch((error: unknown) => {
    if (!pictures.some(Boolean)) throw error;
    return draw(known, shape, fonts, pictures.map(() => null));
  });
  // Replaces the year-long public cache that ImageResponse asks for: a card
  // someone stops sharing must not live on in it.
  return new Response(png, { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'private, no-store' } });
}

async function draw(
  known: TasteCard,
  shape: 'wide' | 'card',
  [textFont, titleFont]: Awaited<ReturnType<typeof loadFonts>>,
  pictures: (string | null)[]
): Promise<ArrayBuffer> {
  // A movie with neither a poster nor a title we can draw would be an empty tile.
  const loved = known.loved.map((movie, index) => ({ movie, picture: pictures[index] })).filter(({ movie, picture }) => picture || movie.title);
  const card = { ...known, loved: loved.map(({ movie }) => movie) };
  const posters = loved.map(({ picture }) => picture);

  const [width, height] = shape === 'wide' ? [1200, 630] : [1080, 1512];
  const scale = shape === 'wide' ? 1.02 : height / CARD.height;
  const size = (units: number) => units * scale;
  const picture = (
    <TasteCardView card={card} size={size} textSize={size} fonts={{ text: TEXT, title: TITLE }} posters={posters} />
  );

  const image = new ImageResponse(
    (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          height: '100%',
          background: '#0f0a0a',
          color: '#f7ede3',
        }}
      >
        {picture}
        {shape === 'wide' && (
          <div style={{ display: 'flex', flexDirection: 'column', width: 560, marginLeft: 72 }}>
            <div style={{ fontFamily: TITLE, fontSize: 132, lineHeight: 0.88 }}>What’s your movie taste?</div>
            <div style={{ fontFamily: TEXT, fontSize: 34, marginTop: 32 }}>Get your own card on Filmmoo.</div>
            <div style={{ fontFamily: TEXT, fontSize: 28, marginTop: 12, color: '#bdaca3' }}>{SLOGAN}</div>
          </div>
        )}
      </div>
    ),
    {
      width,
      height,
      fonts: [
        { name: TEXT, data: textFont, weight: 700, style: 'normal' },
        { name: TITLE, data: titleFont, weight: 800, style: 'normal' },
      ],
    }
  );
  return image.arrayBuffer();
}
