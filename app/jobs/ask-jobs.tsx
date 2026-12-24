"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

// A student asks the placement team to bring jobs for a role. The team sees it under Search plans.
export default function AskJobs({ role }: { role: string }) {
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  async function ask() {
    setState("busy");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const { data: me } = user ? await supabase.from("student_profiles").select("id, college_id").eq("user_id", user.id).limit(1).maybeSingle() : { data: null };
    if (!me) { setState("error"); return; }
    const { data: open } = await supabase.from("job_keyword_requests").select("id").eq("student_id", me.id).eq("status", "open").ilike("keyword", role).limit(1);
    if (open?.length) { setState("done"); return; }
    const { error } = await supabase.from("job_keyword_requests").insert({ student_id: me.id, college_id: me.college_id, keyword: role });
    setState(error ? "error" : "done");
  }
  if (state === "done") return <span role="status" className="font-semibold text-emerald-700">Your placement team has been asked for “{role}” jobs.</span>;
  return <span><button type="button" disabled={state === "busy"} onClick={() => void ask()} className="font-semibold text-indigo-700 underline disabled:opacity-60">Ask your placement team for more “{role}” jobs</button>{state === "error" && <span role="alert" className="ml-2 text-red-700">Not sent. Try again.</span>}</span>;
}
