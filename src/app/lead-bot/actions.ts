"use server";
/** Run now: queues a batch for an SDR; their computer's agent picks it up within about a minute. */
import { revalidatePath } from "next/cache";
import { supabaseConfigured, teamRpc } from "@/lib/leadbot";

export async function runNow(form: FormData) {
  const sdr = String(form.get("sdr") ?? "").trim().slice(0, 80);
  if (!sdr || !supabaseConfigured()) return;
  await teamRpc("zt_request_run", { p_sdr: sdr, p_by: "Lead Bot page" });
  revalidatePath("/lead-bot");
}
