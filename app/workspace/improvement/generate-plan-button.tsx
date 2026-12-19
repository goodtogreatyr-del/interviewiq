"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles } from "lucide-react";

export default function GeneratePlanButton({ track, by, hasPlans }: { track: string; by: string; hasPlans: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function run() {
    setBusy(true);
    setMsg("Reading the interview reports and writing a plan for each group. This takes up to a minute.");
    try {
      const res = await fetch("/api/workspace/improvement-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ track, by }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; generated?: number; failed?: number; message?: string };
      if (!res.ok) {
        setMsg(data.error ?? "Could not generate the plan. Please try again.");
      } else {
        setMsg(data.message ?? `Done. ${data.generated ?? 0} group plan(s) written${data.failed ? `, ${data.failed} could not be written` : ""}.`);
        router.refresh();
      }
    } catch {
      setMsg("Network problem. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3">
      <button type="button" onClick={run} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
        <Sparkles size={16} /> {busy ? "Writing plan…" : hasPlans ? "Refresh AI action plan" : "Generate AI action plan"}
      </button>
      {msg && <span role="status" className="text-xs text-slate-500">{msg}</span>}
    </div>
  );
}
