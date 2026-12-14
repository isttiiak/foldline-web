import { toAsciiDigits } from "@/lib/text";

import { hasBanglaScript, romanizeBangla } from "./romanize";

/** Lowercase, normalize digits, and strip Latin diacritics (keeping Bangla signs). */
export function foldText(text: string): string {
  return toAsciiDigits(text)
    .normalize("NFD")
    .replace(/\p{M}+/gu, (marks) =>
      /[\u0980-\u09FF]/u.test(marks) ? marks : "",
    )
    .normalize("NFC")
    .toLowerCase()
    .trim();
}

/**
 * Coarse phonetic key for a single token so Bengali transliteration variants
 * (adarsha / adarsh / আদর্শ, productive / প্রোডাক্টিভ, pather / পথের) collapse
 * to the same key.
 */
export function phoneticKey(rawToken: string): string {
  const latin = hasBanglaScript(rawToken) ? romanizeBangla(rawToken) : rawToken;
  let s = foldText(latin).replace(/[^a-z0-9]/g, "");
  if (!s) return "";
  if (/^\d+$/.test(s)) return s;

  // Normalize common English + Bengali spelling equivalents.
  s = s
    .replace(/ph/g, "f")
    .replace(/chh/g, "c")
    .replace(/ch/g, "c")
    .replace(/sh/g, "s")
    .replace(/ck/g, "k")
    .replace(/c(?=[aoubcdfghjklmnpqrstvwxz]|$)/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/q/g, "k")
    .replace(/x/g, "ks")
    .replace(/z/g, "s")
    .replace(/bh/g, "b")
    .replace(/kh/g, "k")
    .replace(/gh/g, "g")
    .replace(/jh/g, "j")
    .replace(/th/g, "t")
    .replace(/dh/g, "d")
    .replace(/rh/g, "r")
    .replace(/ng/g, "n")
    .replace(/[vw]/g, "b")
    .replace(/y/g, "i")
    .replace(/(.)\1+/g, "$1");

  // Keep leading vowel (if any) and drop medial/trailing vowels for consonant skeleton.
  const first = s[0]!;
  const rest = s.slice(1).replace(/[aeiou]/g, "");
  return (first + rest).replace(/(.)\1+/g, "$1");
}

/** Split text into folded words. */
export function tokenize(text: string): string[] {
  return foldText(text)
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}
