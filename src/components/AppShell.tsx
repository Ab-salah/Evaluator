"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AppMark, Icon, type IconName } from "./ui";
import { logout } from "@/app/actions/auth";

type NavItem = { href: string; label: string; icon: IconName; badge?: number; match?: (pathname: string) => boolean };

const logo = process.env.NEXT_PUBLIC_LOGO_PATH || null;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

const active = (pathname: string, item: NavItem) => (item.match ? item.match(pathname) : isActive(pathname, item.href));

// Survey pages other than the report, the form and the waves: the answers list and single answers.
const onSurveyAnswer = (p: string) =>
  p.startsWith("/surveys/") && !["/surveys/new", "/surveys/waves", "/surveys/progress"].some((x) => p === x || p.startsWith(`${x}/`));

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex min-w-0 items-center gap-2.5">
      {logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} alt="" className="h-9 w-auto" />
      ) : (
        <AppMark />
      )}
      <span className="min-w-0 leading-tight text-white">
        <span className="block truncate text-[15px] font-extrabold tracking-tight">Visibility Evaluator</span>
        {!compact && <span className="block text-[11px] font-bold uppercase tracking-[0.14em] text-zain-sky">Reseller audits</span>}
      </span>
    </Link>
  );
}

function Badge({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-auto min-w-5 rounded-full bg-zain-magenta px-1.5 py-0.5 text-center text-[11px] font-extrabold leading-none text-white">
      {n > 99 ? "99+" : n}
    </span>
  );
}

const ADMIN_LINKS: NavItem[] = [
  { href: "/admin/matrix", label: "Visibility matrix", icon: "grid" },
  { href: "/admin/users", label: "Users", icon: "users" },
  { href: "/admin/settings", label: "Settings", icon: "settings" },
];

// Pages that aren't in an admin's phone tab bar, so their account menu lists them.
const ADMIN_PHONE_LINKS: NavItem[] = [
  { href: "/audits", label: "All audits", icon: "list" },
  { href: "/surveys/waves", label: "Survey waves", icon: "calendar" },
  ...ADMIN_LINKS,
];

function UserMenu({ name, email, role }: { name: string; email: string; role: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label="Account menu"
        className="flex h-9 w-9 items-center justify-center rounded-full bg-zain-teal text-sm font-extrabold text-white ring-2 ring-white/30"
      >
        {initials || <Icon name="user" className="h-4 w-4" />}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-50 w-60 animate-rise overflow-hidden rounded-2xl border border-neutral-200 bg-white text-sm shadow-xl">
          <div className="border-b border-neutral-100 px-4 py-3">
            <div className="truncate font-bold text-brand-950">{name}</div>
            <div className="truncate text-xs text-neutral-500">{email}</div>
            <span className="mt-1.5 inline-block rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-700">
              {role === "ADMIN" ? "Admin" : "Field user"}
            </span>
          </div>
          <Link href="/account" onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-2.5 font-bold text-brand-900 hover:bg-brand-50">
            <Icon name="key" className="h-4 w-4" /> Account & password
          </Link>
          {role === "ADMIN" && (
            <div className="border-t border-neutral-100 lg:hidden">
              {ADMIN_PHONE_LINKS.map((l) => (
                <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="flex items-center gap-2 px-4 py-2.5 font-bold text-brand-900 hover:bg-brand-50">
                  <Icon name={l.icon} className="h-4 w-4" /> {l.label}
                </Link>
              ))}
            </div>
          )}
          <form action={logout}>
            <button className="flex w-full items-center gap-2 px-4 py-2.5 text-left font-bold text-red-700 hover:bg-red-50">
              <Icon name="logout" className="h-4 w-4" /> Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function AppShell({
  user,
  reviewCount,
  demo = false,
  children,
}: {
  user: { name: string; email: string; role: "USER" | "ADMIN" };
  reviewCount: number;
  demo?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isAdmin = user.role === "ADMIN";
  const [newOpen, setNewOpen] = useState(false);
  const sheet = useRef<HTMLDivElement>(null);

  // The "New" sheet closes on navigation, Escape or a tap outside it.
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setNewOpen(false);
  }
  useEffect(() => {
    if (!newOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNewOpen(false);
    const onDown = (e: MouseEvent) => !sheet.current?.contains(e.target as Node) && setNewOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [newOpen]);

  const groups: { title?: string; items: NavItem[] }[] = [
    {
      items: [
        { href: "/", label: "Dashboard", icon: "home" },
        { href: "/shops", label: "Shops", icon: "store" },
      ],
    },
    {
      title: "Photo audits",
      items: [
        { href: "/submit", label: "New audit", icon: "camera" },
        { href: "/audits", label: isAdmin ? "All audits" : "My audits", icon: "list" },
        ...(isAdmin ? [{ href: "/review", label: "Review queue", icon: "inbox" as const, badge: reviewCount }] : []),
      ],
    },
    {
      title: "Reseller survey",
      items: [
        { href: "/surveys", label: "Survey report", icon: "chart", match: (p) => p === "/surveys" },
        { href: "/surveys/new", label: "New survey", icon: "clipboard", match: (p) => p === "/surveys/new" },
        { href: "/surveys/progress", label: "Wave progress", icon: "check-circle", match: (p) => p.startsWith("/surveys/progress") },
        { href: "/surveys/responses", label: "Survey answers", icon: "message", match: onSurveyAnswer },
        ...(isAdmin ? [{ href: "/surveys/waves", label: "Waves", icon: "calendar" as const, match: (p: string) => p.startsWith("/surveys/waves") }] : []),
      ],
    },
    ...(isAdmin ? [{ title: "Admin", items: ADMIN_LINKS }] : []),
  ];

  const link = (item: NavItem) => {
    const on = active(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={on ? "page" : undefined}
        className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-bold transition ${
          on ? "bg-white text-brand-900 shadow-sm" : "text-white/75 hover:bg-white/10 hover:text-white"
        }`}
      >
        <Icon name={item.icon} className="h-5 w-5 shrink-0" />
        {item.label}
        <Badge n={item.badge} />
      </Link>
    );
  };

  // Phones get a bottom tab bar with a "New" button in the middle (photo
  // audit or survey). Pages not in the bar are in the account menu.
  const tabs: (NavItem | "new")[] = [
    { href: "/", label: "Home", icon: "home" },
    { href: "/shops", label: "Shops", icon: "store" },
    "new",
    { href: "/surveys", label: "Survey", icon: "chart", match: (p: string) => p === "/surveys" || (p.startsWith("/surveys/") && p !== "/surveys/new") },
    isAdmin ? { href: "/review", label: "Review", icon: "inbox", badge: reviewCount } : { href: "/audits", label: "Audits", icon: "list" },
  ];
  const creating = pathname === "/submit" || pathname === "/surveys/new";

  return (
    <div className="min-h-dvh lg:pl-64 print:pl-0">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-hidden bg-midnight lg:flex print:hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 -left-28 h-96 w-96 bg-zain-pattern opacity-[0.13] mix-blend-screen"
        />
        <div className="relative px-5 pb-5 pt-6">
          <Brand />
        </div>
        <nav className="relative flex-1 space-y-0.5 overflow-y-auto px-3 pb-3">
          {groups.map((g, i) => (
            <div key={g.title ?? i} className="space-y-0.5">
              {g.title && <div className="px-3 pb-1 pt-4 text-[11px] font-extrabold uppercase tracking-[0.14em] text-white/40">{g.title}</div>}
              {g.items.map(link)}
            </div>
          ))}
        </nav>
        <div className="relative m-3 flex items-center gap-3 rounded-2xl bg-white/10 p-3">
          <UserMenuInline user={user} />
        </div>
      </aside>

      {/* Mobile / tablet top bar */}
      <header className="sticky top-0 z-30 bg-midnight pt-[env(safe-area-inset-top)] lg:hidden print:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Brand compact />
          <UserMenu {...user} />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-12 lg:pt-8 print:max-w-none print:p-0">
        {demo && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-zain-lime/70 bg-[#f8fbe3] px-3.5 py-2 text-xs text-brand-900 print:hidden">
            <Icon name="sparkles" className="h-4 w-4 shrink-0 text-[#7f8f12]" />
            <span className="min-w-0 flex-1">
              <b>Demo mode.</b> Sample shops, surveys and simulated AI results, so you can try everything safely. None of it is real data.
            </span>
            {isAdmin && (
              <Link href="/admin/settings#demo" className="shrink-0 font-bold text-brand-700 hover:underline">
                Reset demo
              </Link>
            )}
          </div>
        )}
        {children}
      </main>

      {/* Mobile bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white/95 pb-safe backdrop-blur lg:hidden print:hidden">
        {newOpen && (
          <div
            ref={sheet}
            role="menu"
            className="absolute inset-x-3 bottom-[calc(100%_+_10px)] mx-auto max-w-sm animate-rise overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl"
          >
            {[
              { href: "/submit", icon: "camera" as const, title: "Photo audit", text: "Score a shop front from a photo" },
              { href: "/surveys/new", icon: "clipboard" as const, title: "Survey", text: "Answer the reseller questions for a shop" },
            ].map((o) => (
              <Link key={o.href} href={o.href} role="menuitem" className="flex items-center gap-3 border-b border-neutral-100 px-4 py-3.5 last:border-0 hover:bg-brand-50">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-700 text-white">
                  <Icon name={o.icon} className="h-5 w-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-extrabold text-brand-950">{o.title}</span>
                  <span className="block text-xs text-neutral-500">{o.text}</span>
                </span>
              </Link>
            ))}
          </div>
        )}
        <ul className="mx-auto flex max-w-lg items-stretch justify-around px-2 pt-1.5">
          {tabs.map((item) => {
            if (item === "new") {
              return (
                <li key="new" className="flex-1">
                  <button
                    type="button"
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={() => setNewOpen((o) => !o)}
                    aria-expanded={newOpen}
                    aria-haspopup="menu"
                    className={`relative flex w-full flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold ${creating ? "text-brand-700" : "text-neutral-500"}`}
                  >
                    <span className="-mt-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-700 text-white shadow-lg shadow-brand-900/30 ring-4 ring-white">
                      <Icon name={newOpen ? "x" : "plus"} className="h-6 w-6" />
                    </span>
                    <span>New</span>
                  </button>
                </li>
              );
            }
            const on = active(pathname, item);
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={on ? "page" : undefined}
                  className={`relative flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold ${on ? "text-brand-700" : "text-neutral-500"}`}
                >
                  <Icon name={item.icon} className="h-6 w-6" />
                  <span>{item.label}</span>
                  {item.badge ? (
                    <span className="absolute right-[22%] top-0 min-w-4 rounded-full bg-zain-magenta px-1 text-center text-[10px] font-extrabold leading-4 text-white">
                      {item.badge > 9 ? "9+" : item.badge}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

function UserMenuInline({ user }: { user: { name: string; email: string; role: string } }) {
  return (
    <>
      <div className="min-w-0 flex-1 text-white">
        <div className="truncate text-sm font-bold">{user.name}</div>
        <div className="truncate text-[11px] text-white/60">{user.role === "ADMIN" ? "Admin" : "Field user"}</div>
      </div>
      <Link href="/account" title="Account & password" className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white">
        <Icon name="key" className="h-4 w-4" />
      </Link>
      <form action={logout}>
        <button title="Sign out" className="rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white">
          <Icon name="logout" className="h-4 w-4" />
        </button>
      </form>
    </>
  );
}
