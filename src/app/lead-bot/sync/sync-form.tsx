"use client";
import { useActionState, useState } from "react";
import { syncAction, type SyncState } from "./actions";

export function SyncForm({ query, savedSheet, connectHref, rowCount }: { query: string; savedSheet: string | null; connectHref: string; rowCount: number }) {
  const [state, act, pending] = useActionState<SyncState, FormData>(syncAction, {});
  const [target, setTarget] = useState(savedSheet ? "saved" : "new");
  const opt = (v: string, label: React.ReactNode, extra?: React.ReactNode) => (
    <label className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 ${target === v ? "border-steel bg-canvas" : "border-line"}`}>
      <input type="radio" name="target" value={v} checked={target === v} onChange={() => setTarget(v)} className="mt-1" />
      <span className="flex-1">{label}{target === v && extra}</span>
    </label>
  );
  return (
    <form action={act} className="space-y-3">
      <input type="hidden" name="query" value={query} />
      {savedSheet && opt("saved", <><b>My ZenTrades sheet</b> <span className="text-muted">(the one you synced to last)</span></>,
        <a className="mt-1 block text-xs text-steel hover:underline" href={`https://docs.google.com/spreadsheets/d/${savedSheet}/edit`} target="_blank" rel="noreferrer">Open it</a>)}
      {opt("new", <><b>A new Google Sheet</b> <span className="text-muted">in my Google Drive</span></>)}
      {opt("link", <><b>A sheet I already have</b></>,
        <input name="link" placeholder="Paste the sheet's link (docs.google.com/spreadsheets/d/…)" required
          className="mt-2 w-full rounded-md border border-line px-3 py-1.5 text-sm outline-none focus:border-steel" />)}
      <p className="text-xs text-muted">Leads go to a tab called &quot;ZenTrades leads&quot; (created if missing). Rows already there are skipped, so syncing twice never duplicates.</p>
      <button type="submit" disabled={pending || rowCount === 0} className="inline-flex items-center gap-1.5 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-dark disabled:opacity-60">
        {pending ? "Syncing…" : `Sync ${rowCount} row${rowCount === 1 ? "" : "s"} to Google Sheets`}
      </button>
      {state.ok && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {state.added ? `${state.added} new row${state.added === 1 ? "" : "s"} added` : "Already up to date: nothing new to add"}
          {state.already ? ` (${state.already} already there)` : ""}{state.created ? " to a new sheet" : ""}.{" "}
          <a className="font-medium underline" href={state.url} target="_blank" rel="noreferrer">Open the sheet</a>
        </div>
      )}
      {state.error && <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{state.error}</div>}
      {state.needsSignIn && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Your Google sign-in expired. <a className="font-medium underline" href={connectHref}>Sign in again</a>, then sync.</div>}
    </form>
  );
}
