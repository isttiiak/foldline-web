import { describe, expect, test } from "vitest";

import {
  fromLibrarySpelling,
  spellingsOf,
  toLibrarySpelling,
} from "./library-spelling";

describe("toLibrarySpelling", () => {
  test.each([
    ["পথের পাঁচালী", "pathera pancali"],
    ["হুমায়ূন আহমেদ", "humayuna ahameda"],
    ["লালসালু", "lalasalu"],
    ["শঙ্খনীল কারাগার", "sankhanila karagara"],
    ["প্রদোষে প্রাকৃতজন", "pradoshe prakrtajana"],
    ["চিলেকোঠার সেপাই", "cilekothara sepai"],
    ["বাংলাদেশ ১৯৭১", "bamladesa 1971"],
  ])("%s", (bangla, latin) => {
    expect(toLibrarySpelling(bangla)).toBe(latin);
  });

  test("reads a dotted letter the same in both encodings", () => {
    expect(toLibrarySpelling("\u09DF")).toBe(toLibrarySpelling("\u09AF\u09BC"));
  });
});

describe("fromLibrarySpelling", () => {
  // Real Open Library records.
  test.each([
    ["Humāẏūna Āhameda", "হুমায়ূন আহমেদ"],
    ["Pathera pān̐cālī", "পথের পাঁচালী"],
    ["Śaṅkhanīla kārāgāra.", "শঙ্খনীল কারাগার"],
    ["Cilekoṭhāra sepāi", "চিলেকোঠার সেপাই"],
    ["Pradoshe prākr̥tajana", "প্রদোষে প্রাকৃতজন"],
    ["Meghera opara bāṛi", "মেঘের ওপর বাড়ি"],
    ["Anyaprakāśa", "অন্যপ্রকাশ"],
    ["Hyāri Paṭāra", "হ্যারি পটার"],
    ["Saiẏada Oẏālīullāh", "সৈয়দ ওয়ালীউল্লাহ"],
    ["Bibhūtibhūshaṇa Bandyopādhyāẏa", "বিভূতিভূষণ বন্দ্যোপাধ্যায়"],
    ["Ba'i paṛā", "বই পড়া"],
    ["Jasīmauddīna", "জসীমউদ্দীন"],
    ["Mamatājaudadīna", "মমতাজউদদীন"],
  ])("%s", (latin, bangla) => {
    expect(fromLibrarySpelling(latin)).toBe(bangla.normalize("NFC"));
  });

  test("leaves everything it cannot read for certain", () => {
    for (const text of [
      "Pather Panchali",
      "Opekkha",
      "Himu",
      "Hyāri Paṭāra ayānḍa",
      "A history of Bāṃlādeśa",
      "Mahāśveta Debī",
      "Les Misérables",
      "পথের পাঁচালী",
      "",
    ]) {
      expect(fromLibrarySpelling(text), text).toBeNull();
    }
  });

  test("what it writes can be searched for again", () => {
    const bangla = fromLibrarySpelling("Śyāmala chāẏā")!;
    expect(toLibrarySpelling(bangla)).toBe("syamala chaya");
  });
});

test("spellingsOf gives each spelling once, and Latin text as it is", () => {
  expect(spellingsOf("  লালসালু ")).toEqual(["লালসালু", "lalosalu", "lalasalu"]);
  expect(spellingsOf("the  odyssey")).toEqual(["the odyssey"]);
  expect(spellingsOf("  ")).toEqual([]);
});
