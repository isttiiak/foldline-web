"use server";

import { COVER_BUCKET } from "@/features/books/server/covers";
import { signedInClient } from "@/features/books/server/guard";
import { slug } from "@/features/export/slug";
import { AVATAR_BUCKET } from "@/features/profile/server/queries";
import { RATE_LIMITS } from "@/features/rate-limit/policies";
import type { ActionResult } from "@/lib/action-result";
import { chunkItems, fetchAllPages } from "@/lib/supabase/paginate";

export type PhotoLink = {
  /** Where it goes in the zip. */
  name: string;
  /** Works for an hour. Null when the photo could not be found. */
  url: string | null;
};

const LINK_SECONDS = 60 * 60;
const LINKS_PER_REQUEST = 200;

const extension = (path: string) => path.split(".").at(-1) ?? "webp";

/** Links to every photo the reader added: book covers and their profile photo. */
export async function getPhotoLinksAction(): Promise<
  ActionResult<{ status: "ready"; photos: PhotoLink[] }>
> {
  const session = await signedInClient(RATE_LIMITS.exportData);
  if (!session) return { status: "error", reason: "rateLimited" };
  const { supabase, user } = session;

  const [covers, profile] = await Promise.all([
    fetchAllPages((from, to) =>
      supabase
        .from("editions")
        .select(
          "id, cover_storage_path, works!editions_work_id_user_id_fkey(title)",
        )
        .not("cover_storage_path", "is", null)
        .order("id")
        .range(from, to),
    ),
    supabase
      .from("profiles")
      .select("avatar_path")
      .eq("id", user.id)
      .maybeSingle(),
  ]);
  const error = covers.error ?? profile.error;
  if (error) {
    console.error(`[export] photos read failed: ${error.message}`);
    return { status: "error", reason: "generic" };
  }

  const files = covers.data.flatMap(
    ({ id, cover_storage_path: path, works }) =>
      path
        ? [
            {
              path,
              name: `covers/${slug(works?.title ?? "")}-${id}.${extension(path)}`,
            },
          ]
        : [],
  );
  const links = new Map<string, string>();
  for (const batch of chunkItems(files, LINKS_PER_REQUEST)) {
    const signed = await supabase.storage.from(COVER_BUCKET).createSignedUrls(
      batch.map((file) => file.path),
      LINK_SECONDS,
    );
    if (signed.error) {
      console.error(`[export] photo links failed: ${signed.error.message}`);
      return { status: "error", reason: "generic" };
    }
    for (const item of signed.data) {
      if (item.path && item.signedUrl) links.set(item.path, item.signedUrl);
    }
  }
  const photos: PhotoLink[] = files.map(({ path, name }) => ({
    name,
    url: links.get(path) ?? null,
  }));

  const avatar = profile.data?.avatar_path;
  if (avatar) {
    const { data } = await supabase.storage
      .from(AVATAR_BUCKET)
      .createSignedUrl(avatar, LINK_SECONDS);
    photos.push({
      name: `profile-photo.${extension(avatar)}`,
      url: data?.signedUrl ?? null,
    });
  }
  return { status: "ready", photos };
}
