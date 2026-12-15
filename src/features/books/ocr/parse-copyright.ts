import { toIsbn13 } from "@/features/metadata/isbn";
import { toAsciiDigits } from "@/lib/text";

export type CopyrightPrefill = {
  title?: string;
  authors?: string[];
  publisher?: string;
  publishedDate?: string;
  isbn?: string;
  editionStatement?: string;
  language?: string;
};

const BOILERPLATE_LINE =
  /^(all rights reserved|copyright|©|isbn|আইএসবিএন|printed in|typeset|cover design|library of congress|british library|cataloging|cip|first published|published by|প্রথম প্রকাশ|প্রকাশক|স্বত্ব|সর্বস্বত্ব|মুদ্রণ|মূল্য|price)/i;

function cleanFragment(value: string): string {
  return value
    .replace(/^[\s:|\-\u2013\u2014.,]+/, "")
    .replace(/[\s.|,;]+$/, "")
    .trim();
}

function extractIsbn(text: string): string | undefined {
  const ascii = toAsciiDigits(text);
  // First look right after an ISBN / আইএসবিএন label.
  const labelled = ascii.matchAll(
    /(?:isbn(?:-1[03])?|আইএসবিএন)\s*[:\-]?\s*([0-9xX\-\s]{10,24})/gi,
  );
  for (const match of labelled) {
    const candidate = toIsbn13(match[1] ?? "");
    if (candidate) return candidate;
  }
  // Fallback: scan any 10-17 character digit/dash sequences.
  const sequences = ascii.matchAll(
    /\b(?:97[89][\d\-\s]{10,16}|[\d][\d\-\s]{8,14}[\dX])\b/gi,
  );
  for (const match of sequences) {
    const candidate = toIsbn13(match[0]);
    if (candidate) return candidate;
  }
  return undefined;
}

function extractYear(lines: string[]): string | undefined {
  const priorityPattern =
    /(?:©|copyright|first published|published|প্রথম প্রকাশ|প্রকাশকাল|প্রকাশ|মুদ্রণ)/i;
  for (const line of lines) {
    if (!priorityPattern.test(line)) continue;
    const match = toAsciiDigits(line).match(/\b(1[89]\d{2}|20\d{2})\b/);
    if (match) return match[1];
  }
  for (const line of lines) {
    const match = toAsciiDigits(line).match(/\b(19\d{2}|20\d{2})\b/);
    if (match) return match[1];
  }
  return undefined;
}

function extractPublisher(lines: string[]): string | undefined {
  for (const line of lines) {
    const labelled = line.match(
      /(?:published(?:\s+in\s+[^:]+?)?\s+by|publisher|imprint|প্রকাশক|প্রকাশনা)\s*[:\-]?\s*(.+)$/i,
    );
    if (labelled?.[1]) {
      const cleaned = cleanFragment(
        labelled[1].replace(/\b(19|20)\d{2}\b.*$/, ""),
      );
      if (cleaned.length >= 2) return cleaned.slice(0, 200);
    }
  }
  for (const line of lines) {
    if (
      /(?:press|publications|publishers|publishing|house|প্রকাশনী|প্রকাশন|লাইব্রেরি|বুকস)/i.test(
        line,
      ) &&
      !/all rights reserved/i.test(line)
    ) {
      const cleaned = cleanFragment(line);
      if (cleaned.length >= 2 && cleaned.length <= 120) return cleaned;
    }
  }
  return undefined;
}

function extractAuthors(lines: string[]): string[] | undefined {
  for (const line of lines) {
    const explicit = line.match(
      /^(?:by|author|authors|written by|লেখক|রচনা)\s*[:\-]?\s*(.+)$/i,
    );
    if (explicit?.[1]) {
      const names = explicit[1]
        .split(/[,&]| and | এবং /i)
        .map(cleanFragment)
        .filter((n) => n.length >= 2 && n.length <= 100);
      if (names.length > 0) return names.slice(0, 5);
    }
  }
  for (const line of lines) {
    const copyrightHolder = line.match(
      /(?:copyright\s*©?|©)\s*(?:[0-9০-৯]{4})\s+(?:by\s+)?(.+)$/i,
    );
    if (copyrightHolder?.[1]) {
      const cleaned = cleanFragment(
        copyrightHolder[1]
          .replace(/all rights reserved.*$/i, "")
          .replace(/স্বত্ব.*$/, ""),
      );
      if (
        cleaned.length >= 2 &&
        cleaned.length <= 100 &&
        !/^(the publisher|author)$/i.test(cleaned)
      ) {
        return [cleaned];
      }
    }
  }
  return undefined;
}

function extractEdition(lines: string[]): string | undefined {
  for (const line of lines) {
    if (
      /\b(?:\d+(?:st|nd|rd|th)|first|second|third|fourth|revised)\s+(?:[a-z]+\s+)?(?:edition|printing|impression)\b/i.test(
        line,
      ) ||
      /(?:সংস্করণ|মুদ্রণ)/.test(line)
    ) {
      const cleaned = cleanFragment(line);
      if (cleaned.length >= 2 && cleaned.length <= 120) return cleaned;
    }
  }
  return undefined;
}

function extractTitle(
  lines: string[],
  known: { publisher?: string; authors?: string[]; editionStatement?: string },
): string | undefined {
  for (const line of lines.slice(0, 6)) {
    const cleaned = cleanFragment(line);
    if (cleaned.length < 2 || cleaned.length > 140) continue;
    if (BOILERPLATE_LINE.test(cleaned)) continue;
    if (/^[0-9০-৯\-\s]+$/.test(cleaned)) continue;
    if (known.publisher && cleaned === known.publisher) continue;
    if (known.editionStatement && cleaned === known.editionStatement) continue;
    if (known.authors?.some((a) => cleaned === a)) continue;
    if (/\b(?:www\.|http|@)\b/i.test(cleaned)) continue;
    return cleaned;
  }
  return undefined;
}

/**
 * Parse title, authors, publisher, year, ISBN, edition statement, and script
 * language from raw OCR text of a book's copyright or title page.
 */
export function parseCopyrightPage(rawText: string): CopyrightPrefill {
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const isbn = extractIsbn(rawText);
  const publishedDate = extractYear(lines);
  const publisher = extractPublisher(lines);
  const authors = extractAuthors(lines);
  const editionStatement = extractEdition(lines);
  const title = extractTitle(lines, { publisher, authors, editionStatement });

  const hasBangla = /[\u0980-\u09FF]/.test(rawText);
  const hasLatin = /[A-Za-z]{3,}/.test(rawText);
  const language = hasBangla ? "bn" : hasLatin ? "en" : undefined;

  return {
    ...(title ? { title } : {}),
    ...(authors ? { authors } : {}),
    ...(publisher ? { publisher } : {}),
    ...(publishedDate ? { publishedDate } : {}),
    ...(isbn ? { isbn } : {}),
    ...(editionStatement ? { editionStatement } : {}),
    ...(language ? { language } : {}),
  };
}
