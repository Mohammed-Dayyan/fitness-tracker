"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, Dumbbell, LayoutDashboard, Plus, TrendingUp, UserRound } from "lucide-react";

const ITEMS = [
  { href: "/", label: "Today", icon: LayoutDashboard },
  { href: "/history", label: "History", icon: CalendarDays },
  { href: "/trends", label: "Progress", icon: TrendingUp },
  { href: "/exercises", label: "Lifts", icon: Dumbbell },
  { href: "/settings", label: "You", icon: UserRound },
];
/** Pages that live under "You" for highlighting. */
const UNDER_YOU = ["/settings", "/data"];

function useActive() {
  const pathname = usePathname();
  return (href: string) =>
    href === "/" ? pathname === "/" : href === "/settings" ? UNDER_YOU.some((p) => pathname.startsWith(p)) : pathname.startsWith(href);
}

/** Opens the log box from anywhere: on Today it scrolls to it and focuses it, elsewhere it goes there. */
function useOpenLog() {
  const pathname = usePathname();
  const router = useRouter();
  return (e: React.MouseEvent) => {
    if (pathname !== "/") return; // the link's own navigation to /#log handles it
    const box = document.querySelector<HTMLTextAreaElement>("#log textarea");
    if (!box) return;
    e.preventDefault();
    document.getElementById("log")?.scrollIntoView({ behavior: "smooth", block: "start" });
    box.focus({ preventScroll: true });
    router.replace("/#log", { scroll: false });
  };
}

export function SideNav() {
  const isActive = useActive();
  const openLog = useOpenLog();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      <Link href="/#log" onClick={openLog} className="btn-primary mb-4 inline-flex h-10 items-center justify-center gap-2 rounded-[10px] text-sm font-semibold">
        <Plus aria-hidden className="size-4" />
        Log food
      </Link>
      {ITEMS.map(({ href, label, icon: Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={isActive(href) ? "page" : undefined}
          className="flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium text-ink-2 hover:bg-[var(--nav-active-bg)] hover:text-ink aria-[current=page]:bg-[var(--nav-active-bg)] aria-[current=page]:text-ink"
        >
          <Icon aria-hidden className="size-4" />
          {label}
        </Link>
      ))}
    </nav>
  );
}

const BOTTOM = [ITEMS[0], ITEMS[1], null, ITEMS[2], ITEMS[4]];

export function BottomNav() {
  const isActive = useActive();
  const openLog = useOpenLog();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 items-end border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {BOTTOM.map((item) =>
        item ? (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive(item.href) ? "page" : undefined}
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 py-2 text-xs font-medium text-muted aria-[current=page]:text-accent-ink"
          >
            <item.icon aria-hidden className="size-5" />
            {item.label}
          </Link>
        ) : (
          <Link key="log" href="/#log" onClick={openLog} className="flex min-h-14 flex-col items-center justify-center gap-0.5 py-1.5 text-xs font-semibold text-ink">
            <span className="btn-primary flex size-11 items-center justify-center rounded-full">
              <Plus aria-hidden className="size-5" />
            </span>
            Log
          </Link>
        ),
      )}
    </nav>
  );
}
