import { startRun, getRun, getItems, apifyConfigured } from "./apify";
import { buildContext, fillTemplate, salaryBands } from "./template";

import { mapRow, type CleanJob } from "./mappers";

// Orchestrates the daily job pull. Everything the scheduler needs goes through secret-checked database
// functions, because the app deliberately has no service-role key.

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export async function rpc<T = unknown>(name: string, args: Record<string, unknown>): Promise<T> {
  const response = await fetch(`${URL}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store"
  });
  const text = await response.text();
  if (!response.ok) {
    let message = text;
    try {
      message = JSON.parse(text).message ?? text;
    } catch {}
    throw new Error(String(message).slice(0, 200));
  }
  return (text ? JSON.parse(text) : null) as T;
}

type Source = { id: string; kind: string; actor_id: string; input_template: unknown; only_flagged: boolean };
type Plan = {
  id: string; keyword: string; cities: string[]; exp_min: number | null; exp_max: number | null;
  max_jobs: number; portals: string[]; management_flag: boolean;
};
type CronPlan = { college_id: string; lookback_days: number; max_parallel_runs: number; sources: Source[]; plans: Plan[] };
type Pending = {
  id: string; kind: string; status: string; keyword: string | null; apify_run_id: string | null;
  dataset_id: string | null; input: Record<string, unknown> | null; max_items: number | null;
  actor_id: string | null; field_map: Record<string, unknown> | null; template?: unknown;
};
type Fill = { keyword: string; cities: string[]; days: number; max_jobs: number; last_day: boolean; company?: string | null; exp?: number | null; salary?: number | null };

// A student search is stored as plain facts. The request for the actor is made here, from the source's own template.
export function searchInput(template: unknown, fill: Fill): Record<string, unknown> {
  const city = fill.cities[0] ?? "";
  // no experience chosen: fresher to 3 years, as before; a chosen experience asks for jobs that fit exactly that
  const exp = typeof fill.exp === "number" ? fill.exp : null;
  const company = (fill.company ?? "").trim();
  const ctx = buildContext({ keyword: fill.keyword, city, cities: fill.cities, expMin: exp ?? 0, expMax: exp ?? 3, maxJobs: fill.max_jobs, days: fill.days });
  // LinkedIn only knows 24 hours, a week or a month
  return fillTemplate(template, {
    ...ctx, company, companies: company ? [company] : [], exp_level: exp, salary_bands: salaryBands(fill.salary),
    linkedin_date: fill.last_day || fill.days <= 1 ? "past24Hours" : "pastWeek"
  });
}

export type QueuedRun = { plan_id: string | null; source_id: string; kind: string; keyword: string; max_items: number; input: Record<string, unknown> };

export function buildRuns(cfg: CronPlan, opts?: { onlyKind?: string; onlyKeyword?: string; limitItems?: number; onlyOnePlan?: boolean }): QueuedRun[] {
  const runs: QueuedRun[] = [];
  let plans = cfg.plans;
  if (opts?.onlyKeyword) plans = plans.filter((p) => p.keyword === opts.onlyKeyword);
  if (opts?.onlyOnePlan) plans = plans.slice(0, 1);
  for (const plan of plans) {
    for (const source of cfg.sources) {
      if (opts?.onlyKind && source.kind !== opts.onlyKind) continue;
      if (!plan.portals.includes(source.kind)) continue;
      if (source.only_flagged && !plan.management_flag) continue;
      // A request that has a place for several cities is sent once; otherwise there is one request per city.
      const together = plan.cities.length > 1 && /\{\{\s*(other_)?cities\s*\}\}/.test(JSON.stringify(source.input_template ?? {}));
      const cities = together ? [plan.cities[0]] : plan.cities.length > 0 ? plan.cities : [""];
      const perCity = Math.max(5, Math.ceil(plan.max_jobs / cities.length));
      for (const city of cities) {
        const maxItems = opts?.limitItems ?? perCity;
        const ctx = buildContext({
          keyword: plan.keyword, city, cities: together ? plan.cities : city ? [city] : [], expMin: plan.exp_min, expMax: plan.exp_max,
          maxJobs: maxItems, days: cfg.lookback_days
        });
        const input = fillTemplate(source.input_template, ctx);
        runs.push({
          plan_id: plan.id, source_id: source.id, kind: source.kind, keyword: plan.keyword, max_items: maxItems,
          input: { ...input, _ctx: { city: together ? "" : city, keyword: plan.keyword } }
        });
      }
    }
  }
  return runs;
}

export async function queueRuns(secret: string, runs: QueuedRun[], trigger: "cron" | "manual" | "test", dedupe: boolean): Promise<number> {
  if (runs.length === 0) return 0;
  return rpc<number>("jobs_queue_runs", { p_secret: secret, p_runs: runs, p_trigger: trigger, p_dedupe: dedupe });
}

export type TickResult = {
  purged: number; queued: number; started: number; collected: number; failed: number;
  waiting: number; message?: string;
};

export async function tick(secret: string, opts: { plan: boolean; fast?: boolean }): Promise<TickResult> {
  const result: TickResult = { purged: 0, queued: 0, started: 0, collected: 0, failed: 0, waiting: 0 };
  if (!opts.fast) result.purged = await rpc<number>("jobs_purge", { p_secret: secret });
  const cfg = await rpc<CronPlan>("jobs_cron_plan", { p_secret: secret });

  if (opts.plan) result.queued = await queueRuns(secret, buildRuns(cfg), "cron", true);

  if (!apifyConfigured()) {
    result.message = "APIFY_TOKEN is not set on the server, so nothing was started.";
    return result;
  }

  const pending = (await rpc<Pending[]>("jobs_pending_runs", { p_secret: secret })) ?? [];

  // 1) collect finished runs
  for (const run of pending.filter((p) => p.status === "running" && p.apify_run_id)) {
    try {
      const info = await getRun(run.apify_run_id!);
      if (info.status === "SUCCEEDED") {
        const raw = await getItems(info.defaultDatasetId, Math.min(2000, (run.max_items ?? 200) + 50));
        const fill = (run.input as { _fill?: Fill } | null)?._fill;
        const ctx = (run.input as { _ctx?: { city?: string; keyword?: string; terms?: string[] } } | null)?._ctx;
        const jobs: CleanJob[] = [];
        let rejected = 0;
        for (const row of raw) {
          const mapped = mapRow(row, { kind: run.kind, keyword: run.keyword, city: ctx?.city ?? fill?.cities[0] ?? null, fieldMap: run.field_map, terms: ctx?.terms ?? null });
          if (mapped.job) jobs.push(mapped.job);
          else rejected += 1;
        }
        await rpc("jobs_ingest", { p_secret: secret, p_run: run.id, p_jobs: jobs, p_fetched: raw.length, p_rejected: rejected });
        await rpc("jobs_run_update", { p_secret: secret, p_run: run.id, p_status: "succeeded", p_apify_run: null, p_dataset: null, p_error: null });
        result.collected += 1;
      } else if (["FAILED", "ABORTED", "TIMED-OUT"].includes(info.status)) {
        await rpc("jobs_run_update", { p_secret: secret, p_run: run.id, p_status: "failed", p_apify_run: null, p_dataset: null, p_error: `Apify run ${info.status}` });
        result.failed += 1;
      } else {
        result.waiting += 1;
      }
    } catch (error) {
      await rpc("jobs_run_update", { p_secret: secret, p_run: run.id, p_status: "failed", p_apify_run: null, p_dataset: null, p_error: error instanceof Error ? error.message : "Collect failed" }).catch(() => {});
      result.failed += 1;
    }
  }

  // 2) start queued runs up to the parallel cap
  const runningNow = pending.filter((p) => p.status === "running").length - result.collected - result.failed;
  let slots = Math.max(0, cfg.max_parallel_runs - runningNow);
  for (const run of pending.filter((p) => p.status === "queued")) {
    if (slots <= 0) break;
    if (!run.actor_id || !run.actor_id.trim()) {
      await rpc("jobs_run_update", { p_secret: secret, p_run: run.id, p_status: "failed", p_apify_run: null, p_dataset: null, p_error: "No actor selected for this source" });
      result.failed += 1;
      continue;
    }
    if (!(await rpc<boolean>("jobs_run_claim", { p_secret: secret, p_run: run.id }))) continue; // another call already took it
    try {
      const { _ctx, _fill, ...plain } = (run.input ?? {}) as Record<string, unknown>;
      void _ctx;
      const input = _fill ? searchInput(run.template, _fill as Fill) : plain;
      const started = await startRun(run.actor_id, input, run.max_items, _fill ? 300 : 900);
      await rpc("jobs_run_update", { p_secret: secret, p_run: run.id, p_status: "running", p_apify_run: started.id, p_dataset: started.defaultDatasetId, p_error: null });
      result.started += 1;
      slots -= 1;
    } catch (error) {
      await rpc("jobs_run_update", { p_secret: secret, p_run: run.id, p_status: "failed", p_apify_run: null, p_dataset: null, p_error: error instanceof Error ? error.message : "Start failed" });
      result.failed += 1;
    }
  }
  result.waiting = pending.filter((p) => p.status === "queued").length - result.started - result.failed + result.waiting;
  return result;
}
