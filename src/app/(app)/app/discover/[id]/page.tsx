import { ArrowLeft, RotateCw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cache, Suspense } from "react";

import { LongText } from "@/components/long-text";
import { getShelfEntries } from "@/features/books/server/queries";
import { shelfFinder } from "@/features/books/shelf-match";
import { AuthorSection } from "@/features/discover/components/author-section";
import { DetailsHero } from "@/features/discover/components/details-hero";
import { DISCOVER_PATH } from "@/features/discover/links";
import { editionIdSchema, workIdSchema } from "@/features/discover/schemas";
import { bookDetails } from "@/features/discover/server/catalogue";
import { getProfile } from "@/features/profile/server/queries";
import {
  RATE_LIMITS,
  rateLimit,
} from "@/features/rate-limit/server/rate-limit";
import { requireUser } from "@/lib/auth";

const MAX_AUTHORS = 2;

/** Once per request: the page and its title share the answer. */
const load = cache(async (id: string, edition: string | null) => {
  const user = await requireUser();
  const limit = await rateLimit(RATE_LIMITS.metadataLookup, user.id);
  if (!limit.ok) return { ok: false as const, reason: "rateLimited" as const };
  return bookDetails(id, edition);
});

async function detailsFor({
  params,
  searchParams,
}: PageProps<"/app/discover/[id]">) {
  const id = workIdSchema.safeParse((await params).id);
  if (!id.success) return null;
  const edition = editionIdSchema.safeParse((await searchParams).edition);
  return load(id.data, edition.success ? edition.data : null);
}

export async function generateMetadata(
  props: PageProps<"/app/discover/[id]">,
): Promise<Metadata> {
  const [details, t] = await Promise.all([
    detailsFor(props),
    getTranslations("Discover.details"),
  ]);
  return { title: details?.ok ? details.value.book.title : t("metaTitle") };
}

/** A book as the catalogue knows it, before (or besides) having it on the shelf. */
export default async function DiscoverBookPage(
  props: PageProps<"/app/discover/[id]">,
) {
  const [t, details, profile, entries] = await Promise.all([
    getTranslations("Discover.details"),
    detailsFor(props),
    getProfile(),
    getShelfEntries(),
  ]);
  if (!details || (!details.ok && details.reason === "not_found")) notFound();
  const defaultFormat = profile?.preferredFormats[0] ?? "paperback";

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-8">
      <Link
        href={DISCOVER_PATH}
        className="flex w-fit press items-center gap-2 rounded-lg text-sm text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>

      {!details.ok ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-3xl border bg-card/60 p-6"
        >
          <p>{t(details.reason === "busy" ? "busy" : "rateLimited")}</p>
          {/* A plain link, so the page is asked for again. */}
          <a
            href=""
            className="inline-flex items-center gap-2 rounded-lg text-sm text-amber hover:underline focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
          >
            <RotateCw className="size-4" aria-hidden />
            {t("retry")}
          </a>
        </div>
      ) : (
        <>
          <DetailsHero
            book={details.value.book}
            shelfBookId={shelfFinder(entries)(details.value.book)}
            defaultFormat={defaultFormat}
          />
          <section
            aria-labelledby="details-about"
            className="flex flex-col gap-4 rounded-3xl border bg-card/60 p-6 backdrop-blur-sm"
          >
            <h2 id="details-about" className="text-xl font-semibold">
              {t("about")}
            </h2>
            {details.value.book.description ? (
              <LongText text={details.value.book.description} />
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("noDescription")}
              </p>
            )}
            {details.value.subjects.length > 0 && (
              <ul aria-label={t("subjects")} className="flex flex-wrap gap-2">
                {details.value.subjects.map((subject) => (
                  <li
                    key={subject}
                    className="rounded-full border border-border bg-background/50 px-3 py-1 text-xs text-muted-foreground"
                  >
                    {subject}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {details.value.authorIds.slice(0, MAX_AUTHORS).map((authorId, i) => (
            <Suspense
              key={authorId}
              fallback={
                <div className="h-48 rounded-3xl border bg-card/40 motion-safe:animate-pulse" />
              }
            >
              <AuthorSection
                authorId={authorId}
                shownAs={details.value.book.authors[i]}
                language={details.value.book.language}
                workId={details.value.workId}
                entries={entries}
                defaultFormat={defaultFormat}
              />
            </Suspense>
          ))}
          <p className="text-xs text-muted-foreground">
            <a
              href={`https://openlibrary.org/works/${details.value.workId}`}
              target="_blank"
              rel="noreferrer"
              className="underline underline-offset-4 hover:text-foreground"
            >
              {t("source")}
            </a>
          </p>
        </>
      )}
    </div>
  );
}
