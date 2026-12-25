"use client";

import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button, buttonVariants } from "@/components/ui/button";
import { EmptyShelf } from "@/features/library/components/empty-shelf";
import { cn } from "@/lib/utils";

/** Shown inside the app shell when a page cannot load, so it never looks like lost books. */
export default function AppError({ retry }: { retry: () => void }) {
  const t = useTranslations("Errors.app");
  return (
    <div role="alert" className="flex flex-1 flex-col gap-8">
      <EmptyShelf title={t("title")} body={t("body")}>
        <div className="flex flex-wrap justify-center gap-3">
          <Button
            size="lg"
            className="h-11 gap-2 rounded-xl px-5"
            onClick={() => retry()}
          >
            <RotateCcw className="size-4" aria-hidden />
            {t("retry")}
          </Button>
          <Link
            href="/app"
            className={cn(
              buttonVariants({ size: "lg", variant: "outline" }),
              "h-11 rounded-xl px-5",
            )}
          >
            {t("back")}
          </Link>
        </div>
      </EmptyShelf>
    </div>
  );
}
