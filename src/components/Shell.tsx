"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const nav = [
  { href: "/", label: "Today", icon: "M4 6h16M4 12h10M4 18h7" },
  { href: "/contacts", label: "Contacts", icon: "M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21a8 8 0 0 1 16 0" },
  { href: "/companies", label: "Companies", icon: "M3 21h18M5 21V7l7-4 7 4v14M9 21v-6h6v6" },
  { href: "/deals", label: "Pipeline", icon: "M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v5h-4z" },
  { href: "/sequences", label: "Sequences", icon: "M5 12h4l3-7 3 14 3-7h1" },
  { href: "/reports", label: "Reports", icon: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { href: "/lead-bot", label: "Lead Bot", icon: "M12 3v4M8 7h8a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3zM9 13h.01M15 13h.01M9 17h6" },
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
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <div className="flex min-h-screen">
      <aside className={`fixed inset-y-0 left-0 z-30 w-56 bg-navy text-white transition-transform md:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="flex h-14 items-center gap-2 px-4 border-b border-white/10">
          <div className="grid h-8 w-8 place-items-center rounded-md bg-brand font-bold">Z</div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">ZenTrades</div>
            <div className="text-[11px] text-white/60">SDR Command Center</div>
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
        <div className="absolute bottom-0 w-full border-t border-white/10 p-4 text-xs text-white/60">
          Preview with sample data.
          <br />Not connected to a CRM yet.
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-20 bg-black/30 md:hidden" onClick={() => setOpen(false)} />}
      <div className="flex-1 md:ml-56 min-w-0">
        <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-line bg-white px-4">
          <button className="md:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Icon d="M4 6h16M4 12h16M4 18h16" /></button>
          <div className="flex-1 max-w-md">
            <input placeholder="Search contacts, companies…" className="w-full rounded-md border border-line bg-canvas px-3 py-1.5 text-sm outline-none focus:border-steel" />
          </div>
          <div className="ml-auto flex items-center gap-2 text-sm">
            <span className="hidden sm:inline text-muted">Abin Mathew · SDR</span>
            <div className="grid h-8 w-8 place-items-center rounded-full bg-steel text-white text-xs font-semibold">AM</div>
          </div>
        </header>
        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
