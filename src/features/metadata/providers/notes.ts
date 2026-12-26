import { plainText } from "./normalize";

/**
 * A description or biography as Open Library keeps it, as plain text: Markdown marks,
 * source links and the "also contained in" lists at the end are dropped.
 */
export function noteText(
  note: string | { value: string } | undefined,
): string | null {
  const text = plainText(typeof note === "string" ? note : note?.value);
  if (!text) return null;
  const tidy = text
    .replace(/\r\n?/g, "\n")
    .replace(/\n\s*-{4,}[\s\S]*$/, "")
    // "[1]: https://..." lines, and what points at them.
    .replace(/^\s*\[[^\]]+\]:.*$/gm, "")
    .replace(/\(?\[source\]\s*(?:\[[^\]]*\]|\([^)]*\))\.?\)?\.?/gi, "")
    .replace(/\[([^\]]+)\](?:\[[^\]]*\]|\([^)]*\))/g, "$1")
    .replace(/(\*{1,3}|_{2,3})(\S(?:.*?\S)?)\1/g, "$2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return tidy || null;
}
