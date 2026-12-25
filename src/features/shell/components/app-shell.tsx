"use client";

import {
  BarChart3,
  BookPlus,
  Flag,
  Library,
  LibraryBig,
  LogOut,
  Menu,
  Quote,
  Search,
  Settings,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { AmbientGlow } from "@/components/ambient-glow";
import { SkipLink } from "@/components/skip-link";
import { Wordmark } from "@/components/brand/wordmark";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { signOutAction } from "@/features/auth/server/actions";
import { OfflineStatus } from "@/features/offline/components/offline-status";
import { ReaderProvider } from "@/features/offline/components/reader-context";
import { clearDeviceData } from "@/features/offline/device";
import { flushProgressQueue } from "@/features/offline/queue";
import { CommandPalette } from "@/features/palette/components/command-palette";
import { UndoProvider } from "@/features/undo/components/undo-toast";
import { UserAvatar } from "@/features/profile/components/user-avatar";
import { springs } from "@/lib/motion";
import { cn } from "@/lib/utils";

type NavKey =
  | "library"
  | "shelves"
  | "highlights"
  | "stats"
  | "goals"
  | "add"
  | "profile"
  | "settings";
type NavItem = { key: NavKey; href: string; icon: LucideIcon };

// Add items here as their routes land (import).
const NAV_ITEMS: NavItem[] = [
  { key: "library", href: "/app", icon: Library },
  { key: "shelves", href: "/app/shelves", icon: LibraryBig },
  { key: "highlights", href: "/app/highlights", icon: Quote },
  { key: "stats", href: "/app/stats", icon: BarChart3 },
  { key: "goals", href: "/app/goals", icon: Flag },
  { key: "add", href: "/app/add", icon: BookPlus },
  { key: "profile", href: "/app/profile", icon: UserRound },
  { key: "settings", href: "/app/settings", icon: Settings },
];

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname.startsWith(href);
}

function NavLinks({
  pillId,
  onNavigate,
  showStats,
}: {
  pillId: string;
  onNavigate?: () => void;
  showStats: boolean;
}) {
  const t = useTranslations("AppNav");
  const pathname = usePathname();

  return (
    <nav aria-label={t("label")}>
      <ul className="flex flex-col gap-1">
        {NAV_ITEMS.filter(({ key }) => showStats || key !== "stats").map(
          ({ key, href, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={key}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex press items-center gap-3 rounded-xl px-3 py-2.5 font-medium focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none",
                    active
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId={pillId}
                      className="absolute inset-0 -z-10 rounded-xl border border-amber/20 bg-gradient-to-r from-amber/15 via-coral/10 to-transparent"
                      transition={springs.snappy}
                    />
                  )}
                  <Icon
                    aria-hidden
                    className={cn(
                      "size-5 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6",
                      active && "text-amber",
                    )}
                  />
                  {t(key)}
                </Link>
              </li>
            );
          },
        )}
      </ul>
    </nav>
  );
}

/** Opens the command palette; shows the keyboard shortcut where there is a keyboard. */
function PaletteButton({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  const t = useTranslations("Palette");
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "group flex w-full press items-center gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5 text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none",
        className,
      )}
    >
      <Search aria-hidden className="size-4" />
      <span className="flex-1 text-left text-sm">{t("open")}</span>
      <kbd
        aria-hidden
        className="hidden rounded-md border px-1.5 py-0.5 font-sans text-xs md:inline"
      >
        ⌘K
      </kbd>
    </button>
  );
}

export type ShellUser = {
  id: string;
  email: string | null;
  name: string | null;
  avatarSrc: string | null;
};

function AccountFooter({
  user,
  onNavigate,
}: {
  user: ShellUser;
  onNavigate?: () => void;
}) {
  const t = useTranslations("AppNav");

  return (
    <div className="flex flex-col gap-2">
      <Link
        href="/app/profile"
        onClick={onNavigate}
        className="group flex press items-center gap-3 rounded-xl px-2 py-2 hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
      >
        <UserAvatar
          src={user.avatarSrc}
          name={user.name ?? user.email}
          size={36}
          className="ring-2 ring-amber/30 transition-transform duration-300 group-hover:scale-105"
        />
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm font-medium">
            {user.name ?? t("yourProfile")}
          </span>
          {user.email && (
            <span
              className="truncate text-xs text-muted-foreground"
              title={user.email}
            >
              {user.email}
            </span>
          )}
        </span>
      </Link>
      <form action={() => signOut(user.id)}>
        <button
          type="submit"
          className="group flex w-full press items-center gap-3 rounded-xl px-3 py-2.5 font-medium text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          <LogOut
            aria-hidden
            className="size-5 transition-transform duration-300 group-hover:translate-x-0.5"
          />
          {t("signOut")}
        </button>
      </form>
    </div>
  );
}

/**
 * Send anything still waiting, then forget this device's copy of the reader's
 * pages and queue before signing out (a shared phone shows nothing of them).
 */
async function signOut(userId: string) {
  await flushProgressQueue().catch(() => null);
  await clearDeviceData(userId).catch(() => undefined);
  await signOutAction();
}

export function AppShell({
  children,
  user,
  showStats = true,
}: {
  children: React.ReactNode;
  user: ShellUser;
  /** False when the reader hid their stats: the link and the palette entry go away. */
  showStats?: boolean;
}) {
  const t = useTranslations("Common");
  const tPalette = useTranslations("Palette");
  const [open, setOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // ⌘K on Mac, Ctrl+K elsewhere, from anywhere in the app.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((current) => !current);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <ReaderProvider userId={user.id}>
      <div className="relative isolate flex min-h-full flex-1">
        <SkipLink />
        <AmbientGlow className="opacity-60" />
        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          showStats={showStats}
        />

        <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-8 border-r border-sidebar-border bg-sidebar/70 px-4 py-6 backdrop-blur-md md:flex">
          <Wordmark href="/app" className="px-2" />
          <PaletteButton onClick={() => setPaletteOpen(true)} />
          <NavLinks pillId="nav-pill-desktop" showStats={showStats} />
          <div className="mt-auto">
            <AccountFooter user={user} />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-sidebar-border px-4 py-3 md:hidden">
            <Wordmark href="/app" />
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="icon-lg"
                aria-label={tPalette("open")}
                onClick={() => setPaletteOpen(true)}
              >
                <Search aria-hidden />
              </Button>
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon-lg"
                      aria-label={t("openMenu")}
                    />
                  }
                >
                  <Menu aria-hidden />
                </SheetTrigger>
                <SheetContent
                  side="left"
                  closeLabel={t("close")}
                  className="w-72 bg-sidebar px-4 py-6"
                >
                  <SheetTitle className="sr-only">{t("openMenu")}</SheetTitle>
                  <Wordmark href="/app" className="mb-6 px-2" />
                  <NavLinks
                    pillId="nav-pill-mobile"
                    showStats={showStats}
                    onNavigate={() => setOpen(false)}
                  />
                  <div className="mt-auto">
                    <AccountFooter
                      user={user}
                      onNavigate={() => setOpen(false)}
                    />
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </header>

          <main
            id="main"
            tabIndex={-1}
            className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-8 outline-none sm:px-6 sm:py-10"
          >
            <UndoProvider>{children}</UndoProvider>
          </main>
        </div>
        <OfflineStatus />
      </div>
    </ReaderProvider>
  );
}
