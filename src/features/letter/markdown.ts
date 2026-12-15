import type { EditionFormat } from "@/features/books/schemas";

import type { YearLetter } from "./compute";

export type LetterMarkdownLabels = {
  title: (year: number) => string;
  opening: (year: number, count: number) => string;
  emptyYear: (year: number) => string;
  summaryHeading: string;
  pagesLine: (pages: number, books: number) => string;
  listeningLine: (hours: number, minutes: number, books: number) => string;
  formatsHeading: string;
  formatName: (format: EditionFormat) => string;
  languagesHeading: string;
  languageName: (code: string | null) => string;
  booksHeading: string;
  reflectionsHeading: string;
  highlightsHeading: string;
  by: (authors: string) => string;
  closing: string;
};

function blockquote(text: string): string {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");
}

/** Turn a private year-end letter into a clean standalone Markdown file. */
export function letterToMarkdown(
  letter: YearLetter,
  labels: LetterMarkdownLabels,
): string {
  const sections: string[] = [`# ${labels.title(letter.year)}`, ""];

  if (letter.booksFinished === 0 && letter.highlights.length === 0) {
    sections.push(labels.emptyYear(letter.year), "", labels.closing, "");
    return sections.join("\n");
  }

  sections.push(labels.opening(letter.year, letter.booksFinished));

  const summaryLines: string[] = [];
  if (letter.pagesRead.total > 0) {
    summaryLines.push(
      `- ${labels.pagesLine(letter.pagesRead.total, letter.pagesRead.books)}`,
    );
  }
  if (letter.listening.minutes > 0) {
    const hours = Math.floor(letter.listening.minutes / 60);
    const mins = letter.listening.minutes % 60;
    summaryLines.push(
      `- ${labels.listeningLine(hours, mins, letter.listening.books)}`,
    );
  }
  if (summaryLines.length > 0) {
    sections.push("", `## ${labels.summaryHeading}`, "", ...summaryLines);
  }

  if (letter.formats.length > 0) {
    sections.push(
      "",
      `## ${labels.formatsHeading}`,
      "",
      ...letter.formats.map((f) => `- ${labels.formatName(f.key)}: ${f.count}`),
    );
  }

  if (letter.languages.length > 0) {
    sections.push(
      "",
      `## ${labels.languagesHeading}`,
      "",
      ...letter.languages.map(
        (l) => `- ${labels.languageName(l.key)}: ${l.count}`,
      ),
    );
  }

  if (letter.books.length > 0) {
    sections.push(
      "",
      `## ${labels.booksHeading}`,
      "",
      ...letter.books.map((book) => {
        const who = book.authors.length
          ? ` ${labels.by(book.authors.join(", "))}`
          : "";
        return `- **${book.title}**${who} (${book.finishedOn})`;
      }),
    );
  }

  if (letter.reflections.length > 0) {
    sections.push("", `## ${labels.reflectionsHeading}`);
    for (const item of letter.reflections) {
      sections.push("", `### ${item.title}`, "", blockquote(item.reflection));
    }
  }

  if (letter.highlights.length > 0) {
    sections.push("", `## ${labels.highlightsHeading}`);
    for (const item of letter.highlights) {
      const heading = item.location
        ? `### ${item.bookTitle} (${item.location})`
        : `### ${item.bookTitle}`;
      sections.push("", heading);
      if (item.text?.trim()) {
        sections.push("", blockquote(item.text));
      }
      if (item.note?.trim()) {
        sections.push("", item.note.trim());
      }
    }
  }

  sections.push("", "---", "", labels.closing, "");
  return sections.join("\n");
}
