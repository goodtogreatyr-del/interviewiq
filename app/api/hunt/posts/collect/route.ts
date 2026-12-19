import { NextResponse } from "next/server";
import { ownerContext } from "@/lib/hunt/owner";
import { getItems, getRun } from "@/lib/jobs/apify";
import { mapPost, type CleanPost } from "@/lib/hunt/posts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Checks running scraper runs; when one has finished, cleans the posts and saves them.
export async function POST() {
  const ctx = await ownerContext();
  if (ctx instanceof NextResponse) return ctx;
  const { data: runs } = await ctx.supabase.from("hunt_runs").select("id, query, apify_run_id, dataset_id").eq("kind", "posts").eq("status", "running").limit(10);
  let waiting = 0;
  let done = 0;
  for (const run of runs ?? []) {
    try {
      const info = await getRun(run.apify_run_id as string);
      if (info.status === "SUCCEEDED") {
        const raw = await getItems(info.defaultDatasetId, 500);
        const clean: CleanPost[] = [];
        let dropped = 0;
        for (const row of raw) {
          const m = mapPost(row);
          if (m.post) clean.push(m.post); else dropped += 1;
        }
        const unique = [...new Map(clean.map((p) => [p.post_url, p])).values()];
        let added = 0;
        if (unique.length) {
          const urls = unique.map((p) => p.post_url);
          const { data: existing } = await ctx.supabase.from("hunt_posts").select("post_url").in("post_url", urls);
          const have = new Set((existing ?? []).map((e) => e.post_url as string));
          const fresh = unique.filter((p) => !have.has(p.post_url)).map((p) => ({ ...p, query: run.query as string }));
          if (fresh.length) {
            const { error } = await ctx.supabase.from("hunt_posts").insert(fresh);
            if (error) throw new Error("Could not save posts.");
          }
          added = fresh.length;
        }
        await ctx.supabase.from("hunt_runs").update({ status: "succeeded", fetched: raw.length, added, dropped, finished_at: new Date().toISOString() }).eq("id", run.id);
        done += 1;
      } else if (["FAILED", "ABORTED", "TIMED-OUT"].includes(info.status)) {
        await ctx.supabase.from("hunt_runs").update({ status: "failed", error: `Apify run ${info.status}`, finished_at: new Date().toISOString() }).eq("id", run.id);
        done += 1;
      } else waiting += 1;
    } catch (e) {
      await ctx.supabase.from("hunt_runs").update({ status: "failed", error: (e instanceof Error ? e.message : "Collect failed").slice(0, 300), finished_at: new Date().toISOString() }).eq("id", run.id);
      done += 1;
    }
  }
  return NextResponse.json({ ok: true, waiting, done });
}
