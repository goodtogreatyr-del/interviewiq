import { NextResponse } from "next/server";
import { ownerContext } from "@/lib/hunt/owner";
import { apifyConfigured, startRun } from "@/lib/jobs/apify";
import { fillInput } from "@/lib/hunt/posts";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Starts the owner's Apify actor for ONE search phrase. Only the owner presses this button.
export async function POST(request: Request) {
  const ctx = await ownerContext();
  if (ctx instanceof NextResponse) return ctx;
  if (!apifyConfigured()) return NextResponse.json({ error: "APIFY_TOKEN is not set on the server." }, { status: 500 });
  const { query } = (await request.json().catch(() => ({}))) as { query?: string };
  const { data: cfg } = await ctx.supabase.from("hunt_platform").select("posts_actor_id, posts_input, posts_queries, posts_max").eq("id", 1).maybeSingle();
  if (!cfg) return NextResponse.json({ error: "Settings row is missing." }, { status: 500 });
  const q = (query ?? "").trim();
  if (!q || !(cfg.posts_queries as string[]).includes(q)) return NextResponse.json({ error: "Pick one of the saved search phrases." }, { status: 400 });

  try {
    const input = fillInput(cfg.posts_input, { query: q, max_posts: cfg.posts_max as number }) as Record<string, unknown>;
    const run = await startRun(cfg.posts_actor_id as string, input, cfg.posts_max as number);
    const { error } = await ctx.supabase.from("hunt_runs").insert({ kind: "posts", query: q, status: "running", apify_run_id: run.id, dataset_id: run.defaultDatasetId, created_by: ctx.userId });
    if (error) return NextResponse.json({ error: "Started on Apify but could not record the run." }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Could not start the scraper." }, { status: 502 });
  }
}
