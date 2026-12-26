"use client";

import {
  BookOpen,
  CalendarHeart,
  Clock,
  Headphones,
  Mail,
  PenLine,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";

import type { Profile } from "../server/queries";
import { AvatarEditor } from "./avatar-editor";
import { ProfileForm } from "./profile-form";

function Chip({
  icon: Icon,
  children,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <li className="inline-flex max-w-full items-center gap-2 rounded-full border border-border/70 bg-background/50 px-3 py-1.5 text-sm text-muted-foreground">
      <Icon className="size-4 shrink-0 text-amber" aria-hidden />
      <span className="truncate">{children}</span>
    </li>
  );
}

/**
 * The whole profile on one card: a warm banner with a folded corner, the photo and the
 * essentials. "Edit profile" turns the lower half into the form, and back.
 */
export function ProfileCard({
  profile,
  timeZones,
}: {
  profile: Profile;
  timeZones: string[];
}) {
  const t = useTranslations("Profile.hero");
  const tForm = useTranslations("Profile.form");
  const tFormats = useTranslations("Profile.formats");
  const format = useFormatter();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const editRef = useRef<HTMLButtonElement>(null);
  const name = profile.displayName ?? t("unnamed");

  function close(didSave: boolean) {
    setEditing(false);
    setSaved(didSave);
    // Back to where the reader was, for a keyboard or a screen reader.
    requestAnimationFrame(() => editRef.current?.focus());
  }

  return (
    // CSS entrance (starts dimmed, never hidden), so the page reads before hydration.
    <section
      aria-labelledby="profile-name"
      className="relative enter overflow-hidden rounded-3xl border bg-card/70 backdrop-blur-sm"
    >
      {/* Banner: sunrise gradient, soft light, and a folded page corner. */}
      <div
        aria-hidden
        className="relative h-28 bg-[linear-gradient(120deg,var(--amber),var(--coral)_45%,var(--rose))] sm:h-36"
      >
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgb(255_255_255/0.35),transparent_45%),radial-gradient(circle_at_85%_90%,rgb(60_198_168/0.35),transparent_40%)]" />
        <div className="absolute top-0 right-0 size-14 bg-[linear-gradient(225deg,var(--card)_50%,rgb(0_0_0/0.18)_50%)] sm:size-16" />
      </div>

      <div className="relative flex flex-col gap-6 px-6 pb-7 sm:px-8">
        <div className="-mt-14 sm:-mt-16">
          <AvatarEditor
            avatarSrc={profile.avatarSrc}
            name={name}
            hasOwnPhoto={profile.hasOwnPhoto}
            hasProviderPhoto={profile.hasProviderPhoto}
            editing={editing}
          >
            <div className="flex min-w-0 flex-1 flex-wrap items-end justify-between gap-4 pb-1">
              <div className="flex min-w-0 flex-col gap-1">
                <h2
                  id="profile-name"
                  className="truncate text-3xl font-semibold tracking-tight"
                >
                  {name}
                </h2>
                {profile.email && (
                  <p className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Mail className="size-4 shrink-0" aria-hidden />
                    <span className="truncate">{profile.email}</span>
                  </p>
                )}
              </div>
              {!editing && (
                <Button
                  ref={editRef}
                  type="button"
                  variant="outline"
                  className="h-10 gap-2 rounded-xl px-4"
                  onClick={() => {
                    setSaved(false);
                    setEditing(true);
                  }}
                >
                  <PenLine className="size-4" aria-hidden />
                  {t("edit")}
                </Button>
              )}
            </div>
          </AvatarEditor>
        </div>

        <p role="status" className="text-sm text-teal empty:hidden">
          {saved && tForm("saved")}
        </p>

        {editing ? (
          <ProfileForm
            initial={{
              displayName: profile.displayName,
              bio: profile.bio,
              timezone: profile.timezone,
              preferredFormats: profile.preferredFormats,
              favouriteGenres: profile.favouriteGenres,
            }}
            timeZones={timeZones}
            onSaved={() => close(true)}
            onCancel={() => close(false)}
          />
        ) : (
          <>
            <ul className="flex flex-wrap gap-2" aria-label={t("detailsLabel")}>
              <Chip icon={CalendarHeart}>
                {t("memberSince", {
                  date: format.dateTime(new Date(profile.memberSince), {
                    month: "long",
                    year: "numeric",
                  }),
                })}
              </Chip>
              <Chip icon={BookOpen}>
                {t("booksOnShelf", { count: profile.booksOnShelf })}
              </Chip>
              <Chip icon={Clock}>{profile.timezone.replaceAll("_", " ")}</Chip>
            </ul>

            <p className="max-w-2xl leading-relaxed whitespace-pre-line">
              {profile.bio ?? (
                <span className="text-muted-foreground">{t("noBio")}</span>
              )}
            </p>

            {(profile.favouriteGenres.length > 0 ||
              profile.preferredFormats.length > 0) && (
              <div className="flex flex-col gap-3 sm:flex-row sm:gap-8">
                {profile.preferredFormats.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      <Headphones className="size-3.5" aria-hidden />
                      {t("formats")}
                    </h3>
                    <ul className="flex flex-wrap gap-2">
                      {profile.preferredFormats.map((value) => (
                        <li
                          key={value}
                          className="rounded-full bg-teal/15 px-3 py-1 text-sm text-teal"
                        >
                          {tFormats(value)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {profile.favouriteGenres.length > 0 && (
                  <div className="flex flex-col gap-2">
                    <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                      <Sparkles className="size-3.5" aria-hidden />
                      {t("genres")}
                    </h3>
                    <ul className="flex flex-wrap gap-2">
                      {profile.favouriteGenres.map((genre) => (
                        <li
                          key={genre}
                          className="rounded-full bg-amber/15 px-3 py-1 text-sm text-amber"
                        >
                          {genre}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
