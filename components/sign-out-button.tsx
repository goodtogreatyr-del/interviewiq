"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function SignOutButton() {
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const supabase = createClient();
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setSignedIn(Boolean(data.user));
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setSignedIn(Boolean(session?.user));
    });
    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function handleSignOut() {
    setBusy(true);
    try {
      await createClient().auth.signOut();
    } finally {
      window.location.assign("/login");
    }
  }

  if (!signedIn) return null;

  const showApps = pathname !== "/";

  return (
    <div className="fixed right-4 top-3 z-50 flex items-center gap-2">
      {showApps && (
        <Link
          href="/"
          className="rounded-full border border-slate-300 bg-white/95 px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur hover:bg-slate-50"
        >
          All apps
        </Link>
      )}
      <button
        type="button"
        onClick={handleSignOut}
        disabled={busy}
        aria-label="Sign out"
        className="rounded-full border border-slate-300 bg-white/95 px-4 py-1.5 text-xs font-semibold text-slate-700 shadow-sm backdrop-blur hover:bg-slate-50 disabled:opacity-60"
      >
        {busy ? "Signing out..." : "Sign out"}
      </button>
    </div>
  );
}
