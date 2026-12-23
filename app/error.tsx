"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    void fetch("/api/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ area: `page:${typeof window !== "undefined" ? window.location.pathname : "unknown"}`, message: error.message, detail: `${error.digest ?? ""} ${error.stack ?? ""}`.trim() }),
    }).catch(() => {});
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col justify-center px-6">
      <h1 className="text-xl font-bold text-slate-900">This page could not be loaded</h1>
      <p className="mt-2 text-sm text-slate-600">The problem has been recorded for your placement team. You can try again, or go back to your dashboard.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <button onClick={reset} className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white">Try again</button>
        <Link href="/apps" className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700">Back to apps</Link>
      </div>
    </main>
  );
}
