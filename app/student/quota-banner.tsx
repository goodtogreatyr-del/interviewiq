"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Side = { used: number; limit: number | null };
type Quota = { hr: Side; domain: Side };

// Practice interviews are limited per student, because each one costs the college money at OpenAI.
// Showing what is left before they start avoids a surprise refusal halfway through placement week.
export default function QuotaBanner({ track }: { track: "hr" | "domain" }) {
  const [quota, setQuota] = useState<Quota | null>(null);

  useEffect(() => {
    const supabase = createClient();
    void supabase.rpc("get_my_interview_quota").then(({ data }) => { if (data) setQuota(data as Quota); });
  }, []);

  if (!quota) return null;
  const side = track === "hr" ? quota.hr : quota.domain;
  const name = track === "hr" ? "HR" : "Domain";
  if (side.limit === null) return null;

  const left = Math.max(0, side.limit - side.used);
  const none = left === 0;
  const low = left === 1;

  return (
    <div className={`mt-6 flex items-start gap-3 rounded-2xl border p-4 ${none ? "border-rose-200 bg-rose-50" : low ? "border-amber-200 bg-amber-50" : "border-slate-200 bg-white"}`}>
      {none ? <AlertTriangle size={18} className="mt-0.5 shrink-0 text-rose-600" /> : <CheckCircle2 size={18} className={`mt-0.5 shrink-0 ${low ? "text-amber-600" : "text-emerald-600"}`} />}
      <div className="text-sm leading-6">
        {none ? (
          <p className="font-semibold text-rose-900">You have used all {side.limit} {name} practice interviews. Ask your placement team if you need more.</p>
        ) : (
          <p className="text-slate-700"><b className="text-slate-900">{left} of {side.limit} {name} interviews left.</b> {low ? "This is your last one, so give it your full attention." : "Each attempt counts, so start only when you are ready and in a quiet place."}</p>
        )}
      </div>
    </div>
  );
}
