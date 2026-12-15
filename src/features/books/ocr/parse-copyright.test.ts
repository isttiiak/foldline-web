import { describe, expect, it } from "vitest";

import { parseCopyrightPage } from "./parse-copyright";

describe("parseCopyrightPage", () => {
  it("extracts title, author, publisher, year, edition and ISBN from an English copyright page", () => {
    const sample = `
      Piranesi
      Copyright © 2020 by Susanna Clarke
      All rights reserved.
      First published in the United States by Bloomsbury Publishing
      First US edition
      ISBN 978-1-63557-563-7
    `;
    expect(parseCopyrightPage(sample)).toEqual({
      title: "Piranesi",
      authors: ["Susanna Clarke"],
      publisher: "Bloomsbury Publishing",
      publishedDate: "2020",
      isbn: "9781635575637",
      editionStatement: "First US edition",
      language: "en",
    });
  });

  it("handles Bengali text, Bengali digits and local publishing labels", () => {
    const sample = `
      আদর্শ হিন্দু হোটেল
      লেখক: বিভূতিভূষণ বন্দ্যোপাধ্যায়
      প্রকাশক: মিত্র ও ঘোষ পাবলিশার্স প্রাঃ লিঃ
      পঞ্চম সংস্করণ
      প্রথম প্রকাশ: ১৯৪০
      আইএসবিএন ৯৭৮-৯৮৪-৮৮০০-০০-৩
    `;
    expect(parseCopyrightPage(sample)).toEqual({
      title: "আদর্শ হিন্দু হোটেল",
      authors: ["বিভূতিভূষণ বন্দ্যোপাধ্যায়"],
      publisher: "মিত্র ও ঘোষ পাবলিশার্স প্রাঃ লিঃ",
      publishedDate: "1940",
      isbn: "9789848800003",
      editionStatement: "পঞ্চম সংস্করণ",
      language: "bn",
    });
  });
});
