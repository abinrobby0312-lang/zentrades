"use client";
import { useFormStatus } from "react-dom";

export function RunButton({ label, className }: { label: string; className: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={`${className} disabled:opacity-60`}>{pending ? "Sending…" : label}</button>;
}
