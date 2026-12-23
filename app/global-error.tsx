"use client";

import { useEffect } from "react";

// Last resort: a crash that takes down the whole page is still reported before the user sees this screen.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    void fetch("/api/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ area: "app-crash", message: error.message, detail: `${error.digest ?? ""} ${error.stack ?? ""}`.trim() }),
    }).catch(() => {});
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: "3rem", color: "#0f172a" }}>
        <h1 style={{ fontSize: "1.25rem", fontWeight: 700 }}>Something went wrong</h1>
        <p style={{ marginTop: "0.75rem", color: "#475569" }}>The page could not be shown. Your placement team has been notified automatically.</p>
        <button onClick={reset} style={{ marginTop: "1.25rem", background: "#4f46e5", color: "white", border: 0, borderRadius: "0.75rem", padding: "0.7rem 1.2rem", fontWeight: 600 }}>Try again</button>
      </body>
    </html>
  );
}
