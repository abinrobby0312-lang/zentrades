"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const nav = [
  { href: "/lead-bot", label: "Lead Bot", icon: "M12 3v4M8 7h8a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3zM9 13h.01M15 13h.01M9 17h6" },
  { href: "/reports", label: "Reports", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => path.startsWith(href);
  return (
    <div className="flex min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-30 w-56 bg-navy text-white transition-transform md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-14 items-center gap-2 px-4 border-b border-white/10">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-brand font-bold">Z</div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">ZenTrades</div>
            <div className="text-[11px] text-white/60">Lead sourcing</div>
          </div>
        </div>
        <nav className="p-2">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)}
              className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm ${active(n.href) ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white"}`}>
              <span className={active(n.href) ? "text-brand" : ""}><Icon d={n.icon} /></span>
              {n.label}
            </Link>
          ))}
        </nav>
      </aside>
      {open && <div className="fixed inset-0 z-20 bg-black/30 md:hidden" onClick={() => setOpen(false)} />}
      <div className="flex-1 md:ml-56 min-w-0">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-line bg-white px-4">
          <button className="md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Icon d="M4 6h16M4 12h16M4 18h16" /></button>
          <div className="text-sm font-medium text-navy">ZenTrades Lead Bot</div>
          {!path.startsWith("/login") && <form action="/logout" method="post" className="ml-auto">
            <button className="rounded-md px-3 py-1.5 text-sm text-muted hover:bg-canvas hover:text-ink">Sign out</button>
          </form>}
        </header>
        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
