"use client";
/** Set-up instructions with a Mac / Windows switch, a Copy button and the zip downloads. */
import { useEffect, useState } from "react";
import { DownloadIcon } from "./menu";

type Os = "mac" | "windows";

export function SetupTabs({ mac, windows }: { mac: string; windows: string }) {
  const [os, setOs] = useState<Os>("mac");
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (/Windows/i.test(navigator.userAgent)) setOs("windows"); }, []);
  const cmd = os === "mac" ? mac : windows;
  const copy = async () => { await navigator.clipboard.writeText(cmd); setCopied(true); setTimeout(() => setCopied(false), 1500); };
  const tab = (o: Os, label: string) => (
    <button type="button" onClick={() => { setOs(o); setCopied(false); }} aria-pressed={os === o}
      className={`rounded-md px-3 py-1.5 text-sm font-medium ${os === o ? "bg-navy text-white" : "text-ink hover:bg-canvas"}`}>{label}</button>
  );
  return (
    <div className="p-4 text-sm">
      <div className="mb-3 inline-flex gap-1 rounded-lg border border-line p-1">{tab("mac", "Mac")}{tab("windows", "Windows")}</div>
      <ol className="mb-3 list-decimal space-y-1 pl-5 text-muted">
        <li>Open {os === "mac" ? <><b>Terminal</b> (Spotlight → Terminal)</> : <><b>PowerShell</b> (Start → PowerShell)</>}.</li>
        <li>Copy the command below, paste it and press Enter.</li>
        <li>Type your name when asked. A HubSpot token is optional: press Enter to skip.</li>
      </ol>
      <div className="flex items-stretch gap-2">
        <code className="block min-w-0 flex-1 select-all break-all rounded-md border border-line bg-canvas p-2 font-mono text-xs">{cmd}</code>
        <button type="button" onClick={copy} className="shrink-0 rounded-md bg-brand px-3 text-sm font-medium text-white hover:bg-brand-dark">
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
      <p className="mt-3 text-xs text-muted">
        The bot then starts by itself whenever you log in. Nothing else to open. Run the command again to update the bot; your settings stay.
        The command holds the team code, so share it only inside the team.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-muted">Prefer setting it up by hand?</span>
        <a href={`/lead-bot/download?os=${os}`} className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 font-medium text-ink hover:bg-canvas">
          <DownloadIcon className="h-3.5 w-3.5" /> {os === "mac" ? "Mac" : "Windows"} zip
        </a>
      </div>
    </div>
  );
}
