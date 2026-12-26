import { withSerwist } from "@serwist/turbopack";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

import { Brand, Errors } from "./messages/en.json";

import {
  COVER_IMAGE_ORIGINS,
  COVER_REDIRECT_ORIGINS,
} from "./src/features/covers/origins";

/** Every address a catalogue cover passes through. */
const COVER_SOURCES = [...COVER_IMAGE_ORIGINS, ...COVER_REDIRECT_ORIGINS];

function supabaseOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return raw && URL.canParse(raw) ? new URL(raw).origin : "";
}

function buildCsp(isDev: boolean, extraConnectOrigins: string[] = []): string {
  const supabase = supabaseOrigin();
  const imgSources = ["'self'", "blob:", "data:", supabase, ...COVER_SOURCES]
    .filter(Boolean)
    .join(" ");
  const connectSources = ["'self'", supabase, ...extraConnectOrigins]
    .filter(Boolean)
    .join(" ");
  const formSources = ["'self'", supabase, "https://accounts.google.com"]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSources}`,
    "font-src 'self'",
    `connect-src ${connectSources}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    `form-action ${formSources}`,
    "frame-ancestors 'none'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  env: {
    // Only the lines global-error.tsx needs: importing messages/en.json there
    // would ship the whole file with every page.
    SITE_ERROR_MESSAGES: JSON.stringify({
      Brand,
      Errors: { site: Errors.site },
    }),
  },
  // One very large book of a restore; most requests stay well under the usual 1 MB.
  experimental: {
    serverActions: { bodySizeLimit: "4mb" },
    // Going back to a page just seen is instant. Saving anything clears this
    // (revalidatePath in the server actions), so it never hides a change.
    staleTimes: { dynamic: 30 },
  },
  // Keep the dev-only Next.js badge clear of "Sign out" and the phone's bottom bar,
  // and out of the way of the browser tests altogether.
  devIndicators: process.env.CI ? false : { position: "top-right" },
  async headers() {
    const isDev = process.env.NODE_ENV === "development";
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(), geolocation=()",
          },
          {
            key: "Content-Security-Policy",
            value: buildCsp(isDev),
          },
        ],
      },
      {
        // The service worker must never be served stale from the HTTP cache,
        // and its fetch() caching covers external cover images.
        source: "/serwist/:path*",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          {
            key: "Content-Security-Policy",
            value: buildCsp(isDev, COVER_SOURCES),
          },
        ],
      },
    ];
  },
};

const withNextIntl = createNextIntlPlugin();
export default withSerwist(withNextIntl(nextConfig));
