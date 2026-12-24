import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { apifyConfigured } from "@/lib/jobs/apify";
import { buildRuns, queueRuns, rpc, tick } from "@/lib/jobs/engine";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Admin-only actions from the Job Search admin page: test one source, run all plans now, collect results.
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in first" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { mode?: string; kind?: string; keyword?: string; days?: number };
  const { data: memberships } = await supabase.from("college_memberships").select("role").eq("user_id", user.id);
  const roles = (memberships ?? []).map((m) => m.role as string);
  const isLeader = roles.includes("college_admin") || roles.includes("placement_head");
  const isTeam = isLeader || roles.includes("placement_staff");
  if (!isTeam) return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  if (body.mode === "status") {
    return NextResponse.json({ ok: true, apifyConfigured: apifyConfigured() });
  }
  if (!isLeader) return NextResponse.json({ error: "Only the placement head or admin can run job pulls" }, { status: 403 });

  // RLS only lets leaders read the secret, which is what we want here.
  const { data: settings } = await supabase.from("job_settings").select("ingest_secret").limit(1).maybeSingle();
  const secret = settings?.ingest_secret as string | undefined;
  if (!secret) return NextResponse.json({ error: "Job settings are not set up yet. Reload the page." }, { status: 400 });

  try {
    if (body.mode === "test") {
      if (!body.kind) return NextResponse.json({ error: "Pick a source to test" }, { status: 400 });
      const cfg = await rpc<Parameters<typeof buildRuns>[0]>("jobs_cron_plan", { p_secret: secret });
      // A test uses the source's own settings (even if it is switched off) and the first search plan, capped to 5 results.
      const { data: source } = await supabase.from("job_sources").select("id, kind, actor_id, input_template, only_flagged").eq("kind", body.kind).maybeSingle();
      if (!source) return NextResponse.json({ error: "Source not found" }, { status: 404 });
      if (!String(source.actor_id ?? "").trim()) return NextResponse.json({ error: "Type an actor name for this source and save first." }, { status: 400 });
      // Prefer a keyword that actually uses this portal (for iimjobs, a management / finance one), else the first keyword.
      const usable = cfg.plans.filter((p) => p.portals.includes(source.kind));
      const plan = (body.keyword
        ? cfg.plans.find((p) => p.keyword === body.keyword)
        : (source.kind === "iimjobs" ? usable.find((p) => p.management_flag) : undefined) ?? usable[0] ?? cfg.plans[0]) ?? null;
      if (!plan) return NextResponse.json({ error: "Add at least one search keyword first (Search plans tab)." }, { status: 400 });
      const testCfg = {
        ...cfg,
        sources: [{ id: source.id, kind: source.kind, actor_id: source.actor_id, input_template: source.input_template, only_flagged: false }],
        plans: [{ ...plan, portals: [source.kind], cities: plan.cities.slice(0, 1) }]
      };
      const runs = buildRuns(testCfg, { limitItems: 5 });
      const queued = await queueRuns(secret, runs, "test", false);
      const result = await tick(secret, { plan: false });
      return NextResponse.json({ ok: true, ...result, queued });
    }

    if (body.mode === "now") {
      const cfg = await rpc<Parameters<typeof buildRuns>[0]>("jobs_cron_plan", { p_secret: secret });
      if (cfg.sources.length === 0) return NextResponse.json({ error: "Switch on at least one source first." }, { status: 400 });
      if (cfg.plans.length === 0) return NextResponse.json({ error: "Add at least one search keyword first." }, { status: 400 });
      const days = Math.floor(Number(body.days));
      if (days >= 1 && days <= 30) cfg.lookback_days = days; // the first pull looks further back than the daily one
      const queued = await queueRuns(secret, buildRuns(cfg), "manual", false);
      const result = await tick(secret, { plan: false });
      return NextResponse.json({ ok: true, ...result, queued });
    }

    // collect: start waiting runs and bring in finished ones
    const result = await tick(secret, { plan: false });
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}
