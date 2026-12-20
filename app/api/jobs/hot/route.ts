import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { apifyConfigured, getItems, getRun, startRun } from "@/lib/jobs/apify";
import { mapRow, type CleanJob } from "@/lib/jobs/mappers";
import { parseCity, presetByKey, resolveCustom, resolvePreset, type Resolved } from "@/lib/jobs/hot";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Hot tab search. POST { hk } (a preset) or { hq } (a typed keyword) asks for a search:
//   cached  -> the saved posts are still fresh, nothing is fetched
//   started / running -> a LinkedIn posts run is in flight (shared by everyone who asks the same thing)
//   cap / failed / unavailable -> explained to the student, saved posts (if any) stay visible
// POST { runId } checks a run and, once Apify has finished, saves the posts.

type RunInfo = {
  id: string; status: string; key: string; label: string; apify_run_id: string | null; dataset_id: string | null;
  input: Record<string, unknown> | null; max_items: number | null; created_at: string; actor_id: string | null; field_map: Record<string, unknown> | null;
};

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { hk?: string; hq?: string; city?: string; runId?: string };

  try {
    if (body.runId) return NextResponse.json(await check(supabase, body.runId));

    const pc = parseCity(body.city);
    if (pc && "error" in pc) return NextResponse.json({ error: pc.error }, { status: 400 });
    const city = pc;
    let resolved: Resolved | null = null;
    if (body.hk) {
      const preset = presetByKey(String(body.hk));
      if (preset) resolved = resolvePreset(preset, city);
    } else if (body.hq) {
      const { data: existing } = await supabase.from("hot_searches").select("query_key, label");
      const r = resolveCustom(String(body.hq), (existing ?? []) as Array<{ query_key: string; label: string }>, city);
      if ("error" in r) return NextResponse.json({ error: r.error }, { status: 400 });
      resolved = r;
    }
    if (!resolved) return NextResponse.json({ error: "Pick a field or type a keyword." }, { status: 400 });

    // A city search is only paid for when the domain's saved India-wide posts do not already cover that city.
    if (city) {
      const baseKey = resolved.key.split("@")[0];
      const { data: base } = await supabase.from("hot_searches").select("fetched_at, status").eq("query_key", baseKey).maybeSingle();
      const { data: links } = base ? await supabase.from("hot_search_results").select("job_id").eq("query_key", baseKey).limit(500) : { data: [] };
      const ids = (links ?? []).map((l) => l.job_id as string);
      let covered = 0;
      if (ids.length > 0) {
        const { count } = await supabase.from("jobs").select("id", { count: "exact", head: true }).in("id", ids).ilike("city", `%${city.name}%`);
        covered = count ?? 0;
      }
      const { data: own } = await supabase.from("hot_searches").select("status").eq("query_key", resolved.key).maybeSingle();
      const fresh = base?.fetched_at && Date.now() - new Date(base.fetched_at).getTime() < 24 * 3600e3;
      if (!own && fresh && covered >= 3) {
        return NextResponse.json({ key: resolved.key, label: resolved.label, reusedFrom: null, state: "cached", fetched_at: base?.fetched_at ?? null, covered });
      }
    }

    const { data, error } = await supabase.rpc("hot_request", { p_key: resolved.key, p_label: resolved.label, p_query: resolved.query, p_terms: resolved.terms });
    if (error) return NextResponse.json({ error: error.message.slice(0, 160) }, { status: 400 });
    const res = data as { state: string; run_id?: string; fetched_at?: string; count?: number; has_results?: boolean; scope?: string };
    const base = { key: resolved.key, label: resolved.label, reusedFrom: resolved.reusedFrom };

    if (res.state !== "started") return NextResponse.json({ ...base, ...res, runId: res.run_id ?? null });

    // we own the new run: start it on Apify
    const runId = res.run_id as string;
    if (!apifyConfigured()) {
      await supabase.rpc("hot_fail", { p_run: runId, p_error: "APIFY_TOKEN is not set" });
      return NextResponse.json({ ...base, state: "unavailable" });
    }
    const info = await supabase.rpc("hot_run_info", { p_run: runId });
    const run = info.data as RunInfo | null;
    if (!run?.actor_id) {
      await supabase.rpc("hot_fail", { p_run: runId, p_error: "No actor selected" });
      return NextResponse.json({ ...base, state: "unavailable" });
    }
    try {
      const { _ctx, ...input } = (run.input ?? {}) as Record<string, unknown>;
      void _ctx;
      const started = await startRun(run.actor_id, input, run.max_items);
      await supabase.rpc("hot_attach", { p_run: runId, p_apify_run: started.id, p_dataset: started.defaultDatasetId });
    } catch (e) {
      await supabase.rpc("hot_fail", { p_run: runId, p_error: e instanceof Error ? e.message : "Start failed" });
      return NextResponse.json({ ...base, state: "failed", has_results: res.has_results ?? false });
    }
    return NextResponse.json({ ...base, state: "running", runId });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message.slice(0, 160) : "Failed" }, { status: 500 });
  }
}

async function check(supabase: Awaited<ReturnType<typeof createClient>>, runId: string) {
  const { data, error } = await supabase.rpc("hot_run_info", { p_run: runId });
  if (error || !data) return { state: "failed", error: "Run not found" };
  const run = data as RunInfo;
  if (run.status === "succeeded") return { state: "ready", key: run.key };
  if (run.status === "failed") return { state: "failed", key: run.key };
  const ageSec = (Date.now() - new Date(run.created_at).getTime()) / 1000;
  if (run.status === "queued" || !run.apify_run_id) {
    if (ageSec > 120) { await supabase.rpc("hot_fail", { p_run: runId, p_error: "Did not start" }); return { state: "failed", key: run.key }; }
    return { state: "running", key: run.key };
  }
  if (ageSec > 20 * 60) { await supabase.rpc("hot_fail", { p_run: runId, p_error: "Timed out" }); return { state: "failed", key: run.key }; }

  const apify = await getRun(run.apify_run_id);
  if (["FAILED", "ABORTED", "TIMED-OUT"].includes(apify.status)) {
    await supabase.rpc("hot_fail", { p_run: runId, p_error: `Apify run ${apify.status}` });
    return { state: "failed", key: run.key };
  }
  if (apify.status !== "SUCCEEDED") return { state: "running", key: run.key };

  const raw = await getItems(apify.defaultDatasetId, Math.min(500, (run.max_items ?? 25) + 25));
  const ctx = (run.input as { _ctx?: { city?: string; keyword?: string; terms?: string[] } } | null)?._ctx;
  const jobs: CleanJob[] = [];
  let rejected = 0;
  for (const row of raw) {
    const requireCity = run.key.includes("@") ? (run.label.split(" · ")[1] ?? null) : null;
    const mapped = mapRow(row, { kind: "linkedin_posts", keyword: run.label.split(" · ")[0], requireCity, city: ctx?.city ?? null, fieldMap: run.field_map, terms: ctx?.terms ?? null });
    if (mapped.job) jobs.push(mapped.job); else rejected += 1;
  }
  const done = await supabase.rpc("hot_finish", { p_run: runId, p_jobs: jobs, p_fetched: raw.length, p_rejected: rejected });
  if (done.error) {
    await supabase.rpc("hot_fail", { p_run: runId, p_error: done.error.message });
    return { state: "failed", key: run.key };
  }
  return { state: "ready", key: run.key, fetched: raw.length, kept: jobs.length };
}
