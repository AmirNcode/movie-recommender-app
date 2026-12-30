/**
 * Where the beams of the projector on a taste card go, and the names above
 * them. All numbers are in card units: a card is 400 wide. Kept apart from the
 * component because the page and the picture both draw it.
 */
export const FAN = { width: 384, height: 222, x: 192, y: 206, spread: 0.25 };

/** Name size. The smallest card on a phone needs this much to stay readable. */
const TEXT = 18;
const LINE = 20;
/** A little more than the widest names need, per letter. */
const LETTER = 0.56 * TEXT;
const GAP = 4;

/** Favorite in the middle. Lengths differ by place, so that the names around it fit. */
const PLACES = [
  { angle: 0, min: 160, max: 160 },
  { angle: -0.56, min: 95, max: 125 },
  { angle: 0.56, min: 95, max: 125 },
  { angle: -1.12, min: 55, max: 78 },
  { angle: 1.12, min: 55, max: 78 },
];

export type FanBeam = {
  name: string;
  beam: { angle: number; length: number; path: string };
  label: { lines: string[]; x: number; y: number; width: number; height: number };
};

/** Up to five genres, strongest first. */
export function projectorFan(genres: { name: string; share: number }[]): FanBeam[] {
  return genres.slice(0, PLACES.length).map(({ name, share }, index) => {
    const { angle, min, max } = PLACES[index];
    const length = min + (max - min) * share;
    return { name, beam: { angle, length, path: beamPath(angle, length) }, label: labelFor(name, angle, length) };
  });
}

function labelFor(name: string, angle: number, length: number): FanBeam['label'] {
  const lines = angle === 0 ? [name] : name.split(' ');
  const width = Math.max(...lines.map((line) => line.length)) * LETTER;
  const height = lines.length * LINE;

  const lean = Math.abs(angle);
  // Just above the highest point of the beam, which is its inner corner.
  const y = FAN.y - length * Math.cos(Math.max(0, lean - FAN.spread)) - GAP - height;
  if (angle === 0) return { lines, x: FAN.x - width / 2, y, width, height };

  // Over the end of the beam, but not past the edge or into the next beam in.
  const nextSide = Math.tan(lean - PLACES[2].angle + FAN.spread) * (FAN.y - y);
  const distance = Math.min(Math.max(length * Math.sin(lean), nextSide + GAP + width / 2), FAN.width / 2 - width / 2);
  return { lines, x: round(FAN.x + Math.sign(angle) * distance - width / 2), y, width, height };
}

function beamPath(angle: number, length: number): string {
  const point = (radius: number, side: number) =>
    `${round(FAN.x + radius * Math.sin(angle + side))} ${round(FAN.y - radius * Math.cos(angle + side))}`;
  const { spread } = FAN;
  return `M${point(20, -spread)}L${point(length, -spread)}A${round(length)} ${round(length)} 0 0 1 ${point(length, spread)}L${point(20, spread)}Z`;
}

const round = (value: number) => Math.round(value * 10) / 10;
