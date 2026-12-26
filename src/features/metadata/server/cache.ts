import "server-only";

import { createHash } from "node:crypto";

import type { Json } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

import type { ProviderName } from "../types";

const DAY_SECONDS = 86400;
const MAX_KEY = 500;

export const CACHE_TTL_SECONDS = {
  /** A book found by ISBN changes rarely. */
  hit: 30 * DAY_SECONDS,
  /** "Not found" is retried sooner: providers add records over time. */
  miss: DAY_SECONDS,
  search: DAY_SECONDS,
  /** Kept long, and asked again when older than `fresh` says (`withStaleCache`). */
  kept: 30 * DAY_SECONDS,
} as const;

/** How old an answer may get before it is asked for again, while the old one still shows. */
export const FRESH_SECONDS = {
  row: DAY_SECONDS,
  details: 7 * DAY_SECONDS,
} as const;

/** What a provider said, as far as caching goes. */
export type ProviderOutcome<T> =
  | { status: "found"; value: T }
  | { status: "not_found" }
  | { status: "unavailable" };

type Cached<T> = { found: true; value: T; at?: number } | { found: false };

export type CacheStore = {
  get(provider: ProviderName, key: string): Promise<Json | null>;
  set(
    provider: ProviderName,
    key: string,
    payload: Json,
    ttlSeconds: number,
  ): Promise<void>;
};

/**
 * Cache keys are normalised and never tied to a user: `isbn:9780140449136`,
 * `search:q=the+odyssey&language=en`.
 */
export function cacheKey(
  kind: "isbn" | "search" | "discover" | "book" | "work" | "author",
  value: string,
): string {
  const normalised = value.trim().toLowerCase().replace(/\s+/g, " ");
  const key = `${kind}:${normalised}`;
  // A long search is cut, so a digest keeps two that start alike apart.
  return key.length <= MAX_KEY
    ? key
    : `${key.slice(0, MAX_KEY - 65)}:${createHash("sha256").update(key).digest("hex")}`;
}

/**
 * Serve a provider answer from the cache, or load it and remember it. Found and
 * not-found answers are cached; an unavailable provider is not, so the next call
 * tries again. Cache trouble never blocks a lookup (it fails open).
 */
export async function withCache<T>(
  store: CacheStore,
  provider: ProviderName,
  key: string,
  ttlSeconds: number,
  load: () => Promise<ProviderOutcome<T>>,
): Promise<ProviderOutcome<T>> {
  try {
    const cached = (await store.get(provider, key)) as Cached<T> | null;
    if (cached) {
      return cached.found
        ? { status: "found", value: cached.value }
        : { status: "not_found" };
    }
  } catch (error) {
    console.error(`[metadata] cache read failed: ${String(error)}`);
  }

  const outcome = await load();
  if (outcome.status === "unavailable") return outcome;

  const payload: Cached<T> =
    outcome.status === "found"
      ? { found: true, value: outcome.value }
      : { found: false };
  const ttl = outcome.status === "found" ? ttlSeconds : CACHE_TTL_SECONDS.miss;
  try {
    await store.set(provider, key, payload as Json, ttl);
  } catch (error) {
    console.error(`[metadata] cache write failed: ${String(error)}`);
  }
  return outcome;
}

/**
 * Like `withCache`, for answers that may be a little old: one past `freshSeconds` is
 * served at once and asked for again `later`, so a slow provider is never waited for twice.
 */
export async function withStaleCache<T>(
  store: CacheStore,
  provider: ProviderName,
  key: string,
  freshSeconds: number,
  load: () => Promise<ProviderOutcome<T>>,
  later: (task: () => Promise<void>) => void,
): Promise<ProviderOutcome<T>> {
  const save = async (outcome: ProviderOutcome<T>) => {
    if (outcome.status === "unavailable") return;
    const payload: Cached<T> =
      outcome.status === "found"
        ? { found: true, value: outcome.value, at: Date.now() }
        : { found: false };
    try {
      await store.set(
        provider,
        key,
        payload as Json,
        outcome.status === "found"
          ? CACHE_TTL_SECONDS.kept
          : CACHE_TTL_SECONDS.miss,
      );
    } catch (error) {
      console.error(`[metadata] cache write failed: ${String(error)}`);
    }
  };

  let cached: Cached<T> | null = null;
  try {
    cached = (await store.get(provider, key)) as Cached<T> | null;
  } catch (error) {
    console.error(`[metadata] cache read failed: ${String(error)}`);
  }
  if (cached && !cached.found) return { status: "not_found" };
  if (cached) {
    if (Date.now() - (cached.at ?? 0) > freshSeconds * 1000) {
      later(async () => {
        const outcome = await load();
        // An old answer beats a sudden "nothing".
        if (outcome.status === "found") await save(outcome);
      });
    }
    return { status: "found", value: cached.value };
  }

  const outcome = await load();
  await save(outcome);
  return outcome;
}

/** The real store: `provider_cache`, reachable only with the secret key. */
export function providerCacheStore(): CacheStore {
  const db = createAdminClient();
  return {
    async get(provider, key) {
      const { data, error } = await db
        .from("provider_cache")
        .select("payload")
        .eq("provider", provider)
        .eq("cache_key", key)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.payload ?? null;
    },
    async set(provider, key, payload, ttlSeconds) {
      const now = Date.now();
      const { error } = await db.from("provider_cache").upsert({
        provider,
        cache_key: key,
        payload,
        fetched_at: new Date(now).toISOString(),
        expires_at: new Date(now + ttlSeconds * 1000).toISOString(),
      });
      if (error) throw new Error(error.message);
      // Housekeeping now and then, like rate_limit_hit: drop expired rows.
      if (Math.random() < 0.01) {
        await db
          .from("provider_cache")
          .delete()
          .lt("expires_at", new Date(now).toISOString());
      }
    },
  };
}
