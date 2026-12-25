"use client";

import { NextIntlClientProvider } from "next-intl";

import { SiteError } from "@/components/site-error";

import "./globals.css";

/**
 * The last resort, when even the root layout fails. It replaces that layout, so
 * it brings its own document, styles and messages (inlined by next.config.ts).
 */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider
          locale="en"
          messages={JSON.parse(process.env.SITE_ERROR_MESSAGES ?? "{}")}
        >
          <SiteError retry={retry} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
