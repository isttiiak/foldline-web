const MONTH_NAMES = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];
const MONTHS = MONTH_NAMES.map((name) => name.slice(0, 3));

const two = (value: number) => String(value).padStart(2, "0");

function dated(year: string, month?: number, day?: number): string | null {
  if (!month) return year;
  if (month > 12) return null;
  if (!day) return `${year}-${two(month)}`;
  return day <= 31 ? `${year}-${two(month)}-${two(day)}` : null;
}

/**
 * A catalogue's publication date ("October 20, 2026", "7 April 2026", "01/12/2027",
 * "2026-10") as "2026-10-20", "2026-10" or "2026": as exact as it was written, or null.
 */
export function publishedOn(text: string | null): string | null {
  const value = text?.trim().toLowerCase();
  if (!value) return null;

  const iso = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(value);
  if (iso) {
    return dated(iso[1]!, Number(iso[2] ?? 0), Number(iso[3] ?? 0));
  }
  const numbers = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/.exec(value);
  if (numbers) {
    const [first, second] = [Number(numbers[1]), Number(numbers[3])];
    // Slashes are month first here, unless that cannot be a month. Dots are day first.
    const dayFirst = numbers[2] !== "/" || first > 12;
    return dayFirst
      ? dated(numbers[4]!, second, first)
      : dated(numbers[4]!, first, second);
  }
  const year = /\b(\d{4})\b/.exec(value)?.[1];
  const word = /[a-z]{3,}/.exec(value)?.[0].slice(0, 3);
  if (!year || !word || !MONTHS.includes(word)) return null;
  const day = /\b(\d{1,2})(?:st|nd|rd|th)?\b/.exec(value)?.[1];
  return dated(year, MONTHS.indexOf(word) + 1, Number(day ?? 0));
}

/** The ways a date in this year from `today`'s month on is written, as search words. */
export function monthsAhead(today: string): string[] {
  const [year, month] = [today.slice(0, 4), Number(today.slice(5, 7))];
  return MONTH_NAMES.flatMap((name, i) =>
    i + 1 < month
      ? []
      : [...new Set([name, MONTHS[i]!]), `"${year}-${two(i + 1)}"`],
  );
}

/** Whether a book is still to come, as far as its date tells. `today` is YYYY-MM-DD. */
export function isComing(published: string | null, today: string): boolean {
  const on = publishedOn(published);
  return on !== null && on > today.slice(0, on.length);
}
