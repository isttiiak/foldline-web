import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { Share2 } from "lucide-react";

import { AddBookFlow } from "@/features/books/components/add-book-flow";
import { getShelfEntries } from "@/features/books/server/queries";
import { shelfKeysOf } from "@/features/books/shelf-match";
import { AddTabs } from "@/features/discover/components/add-tabs";
import { DiscoverTab } from "@/features/discover/components/discover-tab";
import { regionForZone } from "@/features/discover/regions";
import { rowIdSchema } from "@/features/discover/schemas";
import { getProfile } from "@/features/profile/server/queries";
import { sharedFindText } from "@/features/pwa/shared";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AddBook");
  return { title: t("metaTitle") };
}

function first(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

/** Two tabs: add a book, or `?tab=discover` (with `&row=` for one row in full). Also the installed app's share target: `?title&text&url` from another app. */
export default async function AddBookPage({
  searchParams,
}: PageProps<"/app/add">) {
  const params = await searchParams;
  const discover = first(params.tab) === "discover";
  const [t, profile, entries] = await Promise.all([
    getTranslations("AddBook"),
    getProfile(),
    getShelfEntries(),
  ]);
  const defaultFormat = profile?.preferredFormats[0] ?? "paperback";
  const row = rowIdSchema.safeParse(first(params.row));
  const shared = sharedFindText({
    title: first(params.title),
    text: first(params.text),
    url: first(params.url),
  });

  return (
    <div className="flex flex-1 flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-semibold tracking-tight">
          <span className="text-sunrise">{t("title")}</span>
        </h1>
        <p className="max-w-2xl text-muted-foreground">
          {t(discover ? "discoverIntro" : "intro")}
        </p>
      </div>
      <AddTabs active={discover ? "discover" : "add"} />
      {!discover && shared && (
        <p className="flex items-center gap-2 text-sm text-teal">
          <Share2 className="size-4" aria-hidden />
          {t("shared")}
        </p>
      )}
      {discover ? (
        <DiscoverTab
          // One row on its own is another page: start it fresh.
          key={row.data ?? "all"}
          row={row.data ?? null}
          savedRegion={profile?.region ?? regionForZone(profile?.timezone)}
          entries={entries}
          defaultFormat={defaultFormat}
        />
      ) : (
        <section className="rounded-3xl border bg-card/60 p-6 backdrop-blur-sm sm:p-8">
          <AddBookFlow
            shared={shared}
            defaultFormat={defaultFormat}
            shelfKeys={shelfKeysOf(entries)}
          />
        </section>
      )}
    </div>
  );
}
