"use client";

import { Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useSyncExternalStore, useTransition } from "react";

import { Button } from "@/components/ui/button";

import { answerTimezoneAction } from "../server/actions";

const UTC_NAMES = ["UTC", "Etc/UTC", "Etc/UCT", "Etc/GMT", "GMT"];

const never = () => () => {};
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * New profiles count days in UTC. When the device is somewhere else, offer its
 * time zone, once: the page leaves this out as soon as the reader has answered.
 */
export function TimezoneOffer() {
  const t = useTranslations("Profile.timezoneOffer");
  // Only the browser knows the device's zone, so the server renders nothing.
  const zone = useSyncExternalStore(never, deviceZone, () => null);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  if (!zone || UTC_NAMES.includes(zone)) return null;

  const answer = (timezone: string | null) =>
    startTransition(async () => {
      const result = await answerTimezoneAction(timezone).catch(() => null);
      setFailed(result?.status !== "saved");
    });

  return (
    <section
      aria-labelledby="timezone-offer-title"
      className="flex flex-col gap-4 rounded-3xl border bg-card/60 p-5 backdrop-blur-sm sm:flex-row sm:items-center sm:justify-between sm:p-6"
    >
      <div className="flex items-start gap-3">
        <Clock className="mt-1 size-5 shrink-0 text-teal" aria-hidden />
        <div className="flex flex-col gap-1">
          <h2 id="timezone-offer-title" className="text-lg font-semibold">
            {t("title", { zone: zone.replaceAll("_", " ") })}
          </h2>
          <p className="text-sm text-muted-foreground">{t("body")}</p>
          {failed && (
            <p role="alert" className="text-sm text-coral">
              {t("error")}
            </p>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Button
          className="h-10 rounded-xl px-4"
          disabled={pending}
          onClick={() => answer(zone)}
        >
          {t("use")}
        </Button>
        <Button
          variant="outline"
          className="h-10 rounded-xl px-4"
          disabled={pending}
          onClick={() => answer(null)}
        >
          {t("keep")}
        </Button>
      </div>
    </section>
  );
}
