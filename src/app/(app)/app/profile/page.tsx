import { Lock } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ProfileCard } from "@/features/profile/components/profile-card";
import { timeZones } from "@/features/profile/schemas";
import { getProfile } from "@/features/profile/server/queries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Profile");
  return { title: t("metaTitle") };
}

export default async function ProfilePage() {
  const t = await getTranslations("Profile");
  const profile = await getProfile();

  if (!profile) {
    return (
      <div className="flex flex-1 flex-col gap-6">
        <h1 className="text-4xl font-semibold tracking-tight">
          <span className="text-sunrise">{t("title")}</span>
        </h1>
        <p role="alert" className="text-muted-foreground">
          {t("unavailable")}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-semibold tracking-tight">
          <span className="text-sunrise">{t("title")}</span>
        </h1>
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock className="size-4 text-teal" aria-hidden />
          {t("private")}
        </p>
      </div>

      <ProfileCard profile={profile} timeZones={timeZones()} />
    </div>
  );
}
