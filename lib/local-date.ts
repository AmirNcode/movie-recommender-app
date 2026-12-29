const DAY_MS = 24 * 60 * 60 * 1000;

/** Today as YYYY-MM-DD on the device's own calendar. Call it in the browser. */
export function localDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Moves a YYYY-MM-DD date by whole days. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whether it can be "today" somewhere on Earth: a real date within a day of the UTC one. */
export function isAcceptableDate(date: string, now: Date): boolean {
  const today = now.toISOString().slice(0, 10);
  return [-1, 0, 1].some((days) => addDays(today, days) === date);
}
