import "server-only";

import { cache } from "react";

import { ratingScaleFrom, type RatingScale } from "@/features/custom/schemas";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

import type { EditionFormat } from "../schemas";
import { settingsObject } from "./settings";

export const AVATAR_BUCKET = "avatars";
const SIGNED_URL_SECONDS = 60 * 60;

export type Profile = {
  id: string;
  email: string | null;
  displayName: string | null;
  /** The photo to show: own upload (signed URL) first, then the Google photo. */
  avatarSrc: string | null;
  hasOwnPhoto: boolean;
  hasProviderPhoto: boolean;
  bio: string | null;
  timezone: string;
  /** The reader answered the offer to use their device's time zone. */
  timezoneAsked: boolean;
  preferredFormats: EditionFormat[];
  favouriteGenres: string[];
  memberSince: string;
  booksOnShelf: number;
  /** The reader hid their stats page. */
  hideStats: boolean;
  /** How ratings look (or "off"). */
  ratingScale: RatingScale;
};

/**
 * The signed-in reader's profile, read with their own client (RLS). Cached per
 * request so the layout and the page share one read.
 */
export const getProfile = cache(async (): Promise<Profile | null> => {
  const user = await getSessionUser();
  if (!user) return null;
  const supabase = await createClient();

  const [{ data: row, error }, { count }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
    supabase.from("works").select("id", { count: "exact", head: true }),
  ]);
  if (error) console.error(`[profile] read failed: ${error.message}`);
  if (!row) return null;
  const settings = settingsObject(row.settings);

  let ownPhoto: string | null = null;
  if (row.avatar_path) {
    const { data } = await supabase.storage
      .from(AVATAR_BUCKET)
      .createSignedUrl(row.avatar_path, SIGNED_URL_SECONDS);
    ownPhoto = data?.signedUrl ?? null;
  }

  return {
    id: row.id,
    email: user.email,
    displayName: row.display_name,
    // `??` fallbacks: a project without migration 0004 (or a stale API schema
    // cache) has no such columns, and the page should still render.
    avatarSrc: ownPhoto ?? row.avatar_url ?? null,
    hasOwnPhoto: Boolean(row.avatar_path),
    hasProviderPhoto: Boolean(row.avatar_url),
    bio: row.bio ?? null,
    timezone: row.timezone,
    preferredFormats: row.preferred_formats ?? [],
    favouriteGenres: row.favourite_genres ?? [],
    memberSince: row.created_at,
    booksOnShelf: count ?? 0,
    timezoneAsked: settings.timezone_asked === true,
    hideStats: settings.hide_stats === true,
    ratingScale: ratingScaleFrom(row.settings),
  };
});
