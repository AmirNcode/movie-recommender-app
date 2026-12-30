import type { CSSProperties } from 'react';
import { SLOGAN } from '@/lib/brand';
import { FAN, projectorFan } from '@/lib/projector-fan';
import { describeCard, type Finish, type TasteCard } from '@/lib/taste-card';
import { cn } from '@/lib/utils';

export const CARD = { width: 400, height: 560 };

/** `edge` is the border. `text` is the same color, light enough to read on the card. */
export const FINISH_COLORS: Record<Finish, { edge: string; text: string }> = {
  Matinee: { edge: '#c1121f', text: '#f7ede3' },
  Premiere: { edge: '#c9ccd3', text: '#d9dce2' },
  Festival: { edge: '#4f8f8b', text: '#8fd0cb' },
  'Gold reel': { edge: '#d6a33c', text: '#edc66f' },
};

/** Strongest genre first. */
const BEAMS = ['#c1121f', '#d9ccc2', '#a89a93', '#7b6a67', '#5e4d4c'];
const INK = '#f7ede3';
const MUTED = '#bdaca3';
const RAISED = '#392829';
const MAX_DIRECTOR = 28;

type Size = string | number;
type ViewProps = {
  card: TasteCard;
  /** Turns card units into a length. A card is 400 by 560 units. */
  size: (units: number) => Size;
  /** The same for text, so that it can have a smallest size. */
  textSize: (units: number) => Size;
  fonts: { text: string; title: string };
  /** One picture for each loved movie. Null shows its title. */
  posters: (string | null)[];
};

/**
 * The card itself, drawn both by the page and by `ImageResponse`. The second
 * knows only inline styles, flexbox and absolute positions, and wants `display`
 * on everything with more than one child.
 */
export function TasteCardView({ card, size, textSize, fonts, posters }: ViewProps) {
  const { edge, text } = FINISH_COLORS[card.finish];
  const title: CSSProperties = { fontFamily: fonts.title, fontWeight: 800 };
  const column: CSSProperties = { display: 'flex', flexDirection: 'column' };
  const director =
    card.director && card.director.length > MAX_DIRECTOR ? `${card.director.slice(0, MAX_DIRECTOR - 1)}…` : card.director;

  return (
    <div
      style={{
        ...column,
        width: size(CARD.width),
        height: size(CARD.height),
        boxSizing: 'border-box',
        padding: size(8),
        borderRadius: size(28),
        background: edge,
        color: INK,
        fontFamily: fonts.text,
        fontWeight: 700,
        textAlign: 'left',
      }}
    >
      <div
        style={{
          ...column,
          justifyContent: 'space-between',
          flexGrow: 1,
          boxSizing: 'border-box',
          paddingTop: size(16),
          paddingBottom: size(16),
          paddingLeft: size(20),
          paddingRight: size(20),
          borderRadius: size(20),
          background: '#171011',
          overflow: 'hidden',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: textSize(16), lineHeight: 1.25 }}>
          <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexShrink: 1 }}>
            {card.name ? `${card.name}’s taste` : 'Taste card'}
          </div>
          <div style={{ color: text, flexShrink: 0, marginLeft: size(12) }}>{card.finish}</div>
        </div>

        <div style={{ ...column, ...title, fontSize: size(56), lineHeight: 0.9 }}>
          <div style={{ whiteSpace: 'nowrap' }}>{card.trait}</div>
          <div style={{ whiteSpace: 'nowrap' }}>{card.character}</div>
        </div>

        <Fan genres={card.genres} size={size} textSize={textSize} />

        <div style={{ display: 'flex', alignItems: 'center' }}>
          {card.loved.map((movie, index) => (
            <div
              key={index}
              style={{
                display: 'flex',
                position: 'relative',
                flexShrink: 0,
                alignItems: 'center',
                justifyContent: 'center',
                width: size(54),
                height: size(81),
                marginRight: size(index === card.loved.length - 1 ? 14 : 6),
                borderRadius: size(8),
                background: RAISED,
                overflow: 'hidden',
              }}
            >
              <div style={{ ...title, fontSize: textSize(15), lineHeight: 0.95, textAlign: 'center', wordBreak: 'break-word' }}>
                {movie.title}
              </div>
              {posters[index] && (
                // Not next/image: ImageResponse cannot draw it, and w185 is already the right size.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={posters[index]}
                  alt=""
                  width={54}
                  height={81}
                  style={{ position: 'absolute', top: 0, left: 0, width: size(54), height: size(81), objectFit: 'cover' }}
                />
              )}
            </div>
          ))}
          <div style={{ ...column, fontSize: textSize(16), lineHeight: 1.3 }}>
            <div>{`${card.seen} movies seen`}</div>
            {card.decade !== null && <div>{`Loves the ${card.decade}s`}</div>}
            {director && <div>{`${director} fan`}</div>}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ ...title, fontSize: textSize(24), lineHeight: 1 }}>Filmmoo</div>
          <div style={{ fontSize: textSize(15), lineHeight: 1, color: MUTED }}>{SLOGAN}</div>
        </div>
      </div>
    </div>
  );
}

function Fan({ genres, size, textSize }: Pick<ViewProps, 'size' | 'textSize'> & { genres: TasteCard['genres'] }) {
  const beams = projectorFan(genres);
  const box = { width: size(FAN.width), height: size(FAN.height) };
  return (
    <div style={{ display: 'flex', position: 'relative', flexShrink: 0, marginLeft: size(-20), ...box }}>
      <svg viewBox={`0 0 ${FAN.width} ${FAN.height}`} {...box} style={{ position: 'absolute', top: 0, left: 0, ...box }}>
        {beams.map(({ name, beam }, index) => (
          <path key={name} d={beam.path} fill={BEAMS[index]} />
        ))}
        <circle cx={FAN.x} cy={FAN.y} r="15" fill={RAISED} />
        <circle cx={FAN.x} cy={FAN.y} r="7" fill={INK} />
      </svg>
      {beams.map(({ name, label }) => (
        <div
          key={name}
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            position: 'absolute',
            left: size(label.x),
            top: size(label.y),
            width: size(label.width),
            height: size(label.height),
            fontSize: textSize(16),
            lineHeight: 1.1,
          }}
        >
          {label.lines.map((line) => (
            <div key={line} style={{ whiteSpace: 'nowrap' }}>
              {line}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** A poster in the size a card needs. */
export const smallPoster = (url: string | null) => url && url.replace(/\/t\/p\/\w+\//, '/t/p/w185/');

const fluid = (units: number) => `${units / 4}cqw`;
const readable = (units: number) => `max(13px, ${units / 4}cqw)`;

/** The card on a page, as wide as its container up to its full size. */
export function TasteCardImage({
  card,
  isPreview = false,
  className,
}: {
  card: TasteCard;
  /** A miniature beside text that says the same: hidden from screen readers. */
  isPreview?: boolean;
  className?: string;
}) {
  return (
    <div
      {...(isPreview ? { 'aria-hidden': true } : { role: 'img', 'aria-label': `${card.finish} taste card. ${describeCard(card)}` })}
      className={cn('@container w-full max-w-100', className)}
    >
      <TasteCardView
        card={card}
        size={fluid}
        textSize={isPreview ? fluid : readable}
        fonts={{ text: 'var(--font-sofia-sans), sans-serif', title: 'var(--font-sofia-condensed), sans-serif' }}
        posters={card.loved.map((movie) => smallPoster(movie.posterUrl))}
      />
    </div>
  );
}
