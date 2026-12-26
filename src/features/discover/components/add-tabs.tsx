import { BookPlus, Compass } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { cn } from "@/lib/utils";

import { DISCOVER_PATH } from "../links";

const TABS = [
  { key: "add", href: "/app/add", icon: BookPlus },
  { key: "discover", href: DISCOVER_PATH, icon: Compass },
] as const;

/** The two ways to a book: look for one you know, or look around. */
export function AddTabs({ active }: { active: "add" | "discover" }) {
  const t = useTranslations("AddBook.tabs");
  return (
    <nav aria-label={t("label")}>
      <ul className="flex w-full gap-1 rounded-2xl border bg-card/60 p-1 sm:w-fit">
        {TABS.map(({ key, href, icon: Icon }) => (
          <li key={key} className="flex-1 sm:flex-none">
            <Link
              href={href}
              aria-current={key === active ? "page" : undefined}
              className={cn(
                "flex h-10 press items-center justify-center gap-2 rounded-xl px-4 text-sm font-medium whitespace-nowrap focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none",
                key === active
                  ? "bg-amber/15 text-amber"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-4" aria-hidden />
              {t(key)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
