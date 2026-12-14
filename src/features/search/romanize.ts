import { toAsciiDigits } from "@/lib/text";

const BANGLA_CHAR = /[\u0980-\u09FF]/;

/** True when the string contains any character in the Bengali Unicode block. */
export function hasBanglaScript(text: string): boolean {
  return BANGLA_CHAR.test(text);
}

const INDEPENDENT_VOWELS: Record<string, string> = {
  অ: "o",
  আ: "a",
  ই: "i",
  ঈ: "i",
  উ: "u",
  ঊ: "u",
  ঋ: "ri",
  এ: "e",
  ঐ: "oi",
  ও: "o",
  ঔ: "ou",
};

const VOWEL_SIGNS: Record<string, string> = {
  "া": "a",
  "ি": "i",
  "ী": "i",
  "ু": "u",
  "ূ": "u",
  "ৃ": "ri",
  "ে": "e",
  "ৈ": "oi",
  "ো": "o",
  "ৌ": "ou",
};

const CONSONANTS: Record<string, string> = {
  ক: "k",
  খ: "kh",
  গ: "g",
  ঘ: "gh",
  ঙ: "ng",
  চ: "ch",
  ছ: "chh",
  জ: "j",
  ঝ: "jh",
  ঞ: "n",
  ট: "t",
  ঠ: "th",
  ড: "d",
  ঢ: "dh",
  ণ: "n",
  ত: "t",
  থ: "th",
  দ: "d",
  ধ: "dh",
  ন: "n",
  প: "p",
  ফ: "ph",
  ব: "b",
  ভ: "bh",
  ম: "m",
  য: "j",
  র: "r",
  ল: "l",
  শ: "sh",
  ষ: "sh",
  স: "s",
  হ: "h",
  ড়: "r",
  ঢ়: "rh",
  য়: "y",
  ৎ: "t",
};

const MODIFIERS: Record<string, string> = {
  "ং": "ng",
  "ঃ": "h",
  "ঁ": "n",
};

const HASANTA = "্";
const NUKTA = "়";

/**
 * Transliterate Bangla script to plain Latin letters for search and provider
 * lookups. Non-Bangla text passes through untouched (Bengali digits become 0-9).
 */
export function romanizeBangla(input: string): string {
  const normalized = toAsciiDigits(input.normalize("NFC"));
  let out = "";

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i]!;
    const next = normalized[i + 1];

    // Special conjuncts: ক্ষ (kh/ksh) and জ্ঞ (gg).
    if (ch === "ক" && next === HASANTA && normalized[i + 2] === "ষ") {
      out += "kh";
      i += 2;
      const after = normalized[i + 1];
      if (after && VOWEL_SIGNS[after]) {
        out += VOWEL_SIGNS[after];
        i++;
      } else if (after && CONSONANTS[after]) {
        out += "o";
      }
      continue;
    }
    if (ch === "জ" && next === HASANTA && normalized[i + 2] === "ঞ") {
      out += "g";
      i += 2;
      const after = normalized[i + 1];
      if (after && VOWEL_SIGNS[after]) {
        out += VOWEL_SIGNS[after];
        i++;
      }
      continue;
    }

    if (INDEPENDENT_VOWELS[ch]) {
      out += INDEPENDENT_VOWELS[ch];
      continue;
    }

    if (MODIFIERS[ch] !== undefined) {
      out += MODIFIERS[ch];
      continue;
    }

    // Handle decomposed nukta forms (ড + ় = ড়, ঢ + ় = ঢ়, য + ় = য়).
    let base = ch;
    if (next === NUKTA) {
      const combined = (ch + NUKTA).normalize("NFC");
      if (CONSONANTS[combined]) {
        base = combined;
        i++;
      }
    }

    const mapped = CONSONANTS[base];
    if (!mapped) {
      if (ch !== HASANTA && ch !== NUKTA && !VOWEL_SIGNS[ch]) {
        out += ch;
      }
      continue;
    }

    out += mapped;
    const after = normalized[i + 1];
    if (!after) continue;

    if (after === HASANTA) {
      // Suppress inherent vowel; skip the hasanta.
      i++;
      // য-ফলা (ya-phala) after consonant: skip silent y before vowel sign.
      if (normalized[i + 1] === "য") {
        const afterYa = normalized[i + 2];
        if (afterYa === "া") {
          out += "a";
          i += 2;
        } else if (afterYa && VOWEL_SIGNS[afterYa]) {
          out += VOWEL_SIGNS[afterYa];
          i += 2;
        } else {
          out += "y";
          i++;
        }
      }
      continue;
    }

    if (VOWEL_SIGNS[after]) {
      out += VOWEL_SIGNS[after];
      i++;
      continue;
    }

    // Inherent vowel between consonants (omitted at word end).
    if (CONSONANTS[after] || MODIFIERS[after] !== undefined) {
      out += "o";
    }
  }

  return out;
}
