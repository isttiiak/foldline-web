import { toAsciiDigits } from "@/lib/text";

import { hasBanglaScript, romanizeBangla } from "./romanize";

/*
 * Libraries write Bengali in Latin letters by one fixed table (ALA-LC): every letter has
 * its own spelling and the silent "a" is always written, so হুমায়ূন আহমেদ is "Humāẏūna
 * Āhameda". Most Bengali records in Open Library are spelled this way.
 *
 * Marks are kept decomposed (NFD) here: "ā" is "a" + U+0304.
 */

const VOWELS: readonly (readonly [
  latin: string,
  letter: string,
  sign: string,
])[] = [
  ["a\u0304", "আ", "া"],
  ["i\u0304", "ঈ", "ী"],
  ["u\u0304", "ঊ", "ূ"],
  ["r\u0325", "ঋ", "ৃ"],
  ["ai", "ঐ", "ৈ"],
  ["au", "ঔ", "ৌ"],
  ["a", "অ", ""],
  ["i", "ই", "ি"],
  ["u", "উ", "ু"],
  ["e", "এ", "ে"],
  ["o", "ও", "ো"],
];

const CONSONANTS: readonly (readonly [latin: string, letter: string])[] = [
  ["kh", "খ"],
  ["gh", "ঘ"],
  ["ch", "ছ"],
  ["jh", "ঝ"],
  ["t\u0323h", "ঠ"],
  ["d\u0323h", "ঢ"],
  ["r\u0323h", "ঢ়"],
  ["th", "থ"],
  ["dh", "ধ"],
  ["ph", "ফ"],
  ["bh", "ভ"],
  ["sh", "ষ"],
  ["n\u0307", "ঙ"],
  ["n\u0303", "ঞ"],
  ["n\u0323", "ণ"],
  ["t\u0323", "ট"],
  ["d\u0323", "ড"],
  ["r\u0323", "ড়"],
  ["s\u0301", "শ"],
  ["s\u0323", "ষ"],
  ["y\u0307", "য়"],
  ["k", "ক"],
  ["g", "গ"],
  ["c", "চ"],
  ["j", "জ"],
  ["t", "ত"],
  ["d", "দ"],
  ["n", "ন"],
  ["p", "প"],
  ["b", "ব"],
  ["m", "ম"],
  ["y", "য"],
  ["r", "র"],
  ["l", "ল"],
  ["s", "স"],
  ["h", "হ"],
];

/** Signs that close a syllable. Both ways of underlining the t are in use. */
const SIGNS: readonly (readonly [latin: string, sign: string])[] = [
  ["m\u0323", "ং"],
  ["h\u0323", "ঃ"],
  ["t\u0331", "ৎ"],
  ["t\u0332", "ৎ"],
  ["n\u0310", "ঁ"],
  ["m\u0310", "ঁ"],
];

const HASANTA = "\u09CD";
const CANDRABINDU = "ঁ";
/** Letters written with a dot below, spelled in two characters like NFC does. */
const nfc = (text: string) => text.normalize("NFC");
const unmarked = (latin: string) => latin.replace(/\p{M}/gu, "");

const LETTER_TO_LATIN = new Map<string, string>([
  ...CONSONANTS.map(
    ([latin, letter]) => [nfc(letter), unmarked(latin)] as const,
  ),
  // Two spellings of ষ are read, one is written.
  ["ষ", "sh"],
]);
const VOWEL_TO_LATIN = new Map(
  VOWELS.map(([latin, letter]) => [letter, unmarked(latin)]),
);
const SIGN_TO_LATIN = new Map(
  VOWELS.filter(([, , sign]) => sign).map(([latin, , sign]) => [
    sign,
    unmarked(latin),
  ]),
);
/** Before these, libraries write the nasal sign ঁ as an n, elsewhere as an m. */
const NASAL_N = /^[কখগঘঙচছজঝঞটঠডঢণতথদধন]/;

/**
 * Bangla script in library spelling, without its accents (catalogue searches ignore
 * them): পথের পাঁচালী becomes "pathera pancali".
 */
export function toLibrarySpelling(input: string): string {
  const text = nfc(toAsciiDigits(input).replace(/[\u200c\u200d]/g, ""));
  let out = "";
  for (let i = 0; i < text.length;) {
    // A letter and its dot (ড়) are one consonant.
    const size = text[i + 1] === "\u09BC" ? 2 : 1;
    const letter = text.slice(i, i + size);
    const consonant = LETTER_TO_LATIN.get(letter);
    i += size;
    if (consonant) {
      out += consonant;
      const next = text[i] ?? "";
      const vowel = SIGN_TO_LATIN.get(next);
      if (vowel) {
        out += vowel;
        i += 1;
      } else if (next === HASANTA) {
        i += 1;
      } else {
        out += "a";
      }
    } else if (letter === CANDRABINDU) {
      out += NASAL_N.test(text.slice(i)) ? "n" : "m";
    } else {
      const sign = SIGNS.find(([, value]) => value === letter)?.[0];
      out += VOWEL_TO_LATIN.get(letter) ?? (sign ? unmarked(sign) : letter);
    }
  }
  return out;
}

/** The marks only library spelling uses. A plain "é" does not count. */
const LIBRARY_MARKS =
  /[aiu]\u0304|[rtdnsmh]\u0323|[ny]\u0307|n\u0303|s\u0301|r\u0325|[nm]\u0310/;
/** English words the letter table could otherwise read as Bengali. */
const ENGLISH = new Set(["a", "the"]);
const JOINERS = /^['’ʼʻ]/;

function wordToBangla(word: string): string | null {
  // "ayā" at the start is অযা in one book and অ্যা in the next.
  if (ENGLISH.has(word) || /^aya\u0304/.test(word)) return null;
  // "auddīn" ends names such as জসীমউদ্দীন: the u is a letter of its own there.
  let rest = word.replace(/au(?=da?di)/g, "a'u");
  let out = "";
  /** Consonants since the last vowel: they join into one conjunct. */
  let run = 0;
  while (rest) {
    const joiner = JOINERS.exec(rest);
    if (joiner) {
      rest = rest.slice(joiner[0].length);
      run = 0;
      continue;
    }
    // "r" + ring is a vowel and "m" + dot a sign, so consonants are tried last. A match
    // must take every mark on its last letter.
    const take = <T extends readonly [string, ...string[]]>(
      table: readonly T[],
    ) =>
      table.find(
        ([latin]) =>
          rest.startsWith(latin) && !/^\p{M}/u.test(rest.slice(latin.length)),
      );
    const vowel = take(VOWELS);
    const sign = vowel ? undefined : take(SIGNS);
    const consonant = vowel || sign ? undefined : take(CONSONANTS);
    if (vowel) {
      out += run > 0 ? vowel[2] : vowel[1];
      run = 0;
    } else if (sign) {
      if (run > 0) return null;
      out += sign[1];
    } else if (consonant) {
      out += (run > 0 ? HASANTA : "") + consonant[1];
      run += 1;
      if (run > 3) return null;
    } else {
      return null;
    }
    rest = rest.slice((vowel ?? sign ?? consonant)![0].length);
  }
  // Library spelling writes the last vowel out: "and" or "world" is not Bengali.
  return run > 1 ? null : out;
}

/**
 * Library spelling back in Bangla script, or null unless every word can be read. Text
 * without library marks is left alone: "Pather Panchali" is an everyday spelling, and
 * reading it letter by letter would give the wrong title.
 */
export function fromLibrarySpelling(input: string): string | null {
  const text = input
    .normalize("NFD")
    .toLowerCase()
    .replace(/[\s=/:;,.]+$/, "")
    .trim();
  if (!LIBRARY_MARKS.test(text) || hasBanglaScript(text)) return null;
  let readable = true;
  const out = text.replace(/[\p{L}\p{M}'’ʼʻ]+/gu, (word) => {
    const bangla = wordToBangla(word);
    if (bangla === null) readable = false;
    return bangla ?? "";
  });
  return readable ? nfc(out) : null;
}

/**
 * The ways a catalogue may spell what was typed: as it is and, for Bangla script, in
 * everyday Latin letters and in library spelling.
 */
export function spellingsOf(text: string): string[] {
  const typed = text.replace(/\s+/g, " ").trim();
  if (!hasBanglaScript(typed)) return typed ? [typed] : [];
  return [
    ...new Set([typed, romanizeBangla(typed).trim(), toLibrarySpelling(typed)]),
  ];
}
