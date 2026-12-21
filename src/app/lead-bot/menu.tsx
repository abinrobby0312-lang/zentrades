"use client";
/** Small interactive pieces for the Lead Bot pages: a dropdown menu and a collapsible section. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";

export function DownloadIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M10 3v10m0 0-4-4m4 4 4-4M4 15v1.5A1.5 1.5 0 0 0 5.5 18h9a1.5 1.5 0 0 0 1.5-1.5V15" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function Chevron({ open, className = "h-4 w-4" }: { open: boolean; className?: string }) {
  return (
    <svg className={`${className} transition-transform ${open ? "rotate-180" : ""}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.17l3.71-3.94a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z" clipRule="evenodd" />
    </svg>
  );
}

/** A button that opens a panel below it (above it when there's no room). The panel floats over the page
 *  (position: fixed), so a table's scroll box can't cut it off. Closes on outside click, Escape, scrolling,
 *  resizing, or a click on a link inside. */
export function Dropdown({ label, icon, buttonClass, panelClass = "w-60", children }: {
  label: string; icon?: "download"; buttonClass: string; panelClass?: string; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!open || !btn.current || !panel.current) return;
    const b = btn.current.getBoundingClientRect();
    const h = panel.current.offsetHeight;
    const right = Math.max(8, window.innerWidth - b.right);
    const below = b.bottom + 4 + h <= window.innerHeight - 8 || b.top - 4 - h < 8;
    setPos(below ? { top: b.bottom + 4, right } : { top: b.top - 4 - h, right });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const close = (e: Event) => { if (!panel.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc);
      window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative inline-block text-left">
      <button ref={btn} type="button" className={buttonClass} aria-haspopup="menu" aria-expanded={open}
        onClick={() => { setPos({ visibility: "hidden" }); setOpen((o) => !o); }}>
        {icon === "download" && <DownloadIcon />}
        {label}
        <Chevron open={open} />
      </button>
      {open && (
        <div ref={panel} role="menu" style={{ position: "fixed", ...pos }}
          className={`z-50 rounded-lg border border-line bg-white p-1 text-sm shadow-lg ${panelClass}`}
          onClick={(e) => { if ((e.target as HTMLElement).closest("a")) setOpen(false); }}>
          {children}
        </div>
      )}
    </div>
  );
}

/** A card whose body opens and closes; remembers the choice in this browser. */
export function Collapsible({ id, title, summary, defaultOpen, children }: {
  id: string; title: string; summary?: React.ReactNode; defaultOpen: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  useEffect(() => {
    const saved = localStorage.getItem(`zt-open-${id}`);
    if (saved !== null) setOpen(saved === "1");
    const fromLink = () => { if (location.hash === `#${id}`) setOpen(true); };
    fromLink();
    window.addEventListener("hashchange", fromLink);
    return () => window.removeEventListener("hashchange", fromLink);
  }, [id]);
  const toggle = () => setOpen((o) => { localStorage.setItem(`zt-open-${id}`, o ? "0" : "1"); return !o; });
  return (
    <section id={id} className="mb-5 scroll-mt-20 rounded-lg border border-line bg-white">
      <button type="button" onClick={toggle} aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-canvas">
        <span>
          <span className="block text-sm font-semibold text-navy">{title}</span>
          {summary && <span className="block text-xs text-muted">{summary}</span>}
        </span>
        <Chevron open={open} className="h-5 w-5 text-muted" />
      </button>
      {open && <div className="border-t border-line">{children}</div>}
    </section>
  );
}
