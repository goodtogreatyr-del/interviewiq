import { NextResponse } from "next/server";
import { ownerContext } from "@/lib/hunt/owner";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ctx = await ownerContext();
  if (ctx instanceof NextResponse) return ctx;
  const b = (await request.json().catch(() => ({}))) as { actor?: string; queries?: string[]; max?: number; input?: string };
  const actor = (b.actor ?? "").trim();
  if (!/^[A-Za-z0-9_.~-]+[/~][A-Za-z0-9_.~-]+$|^[A-Za-z0-9]{12,30}$/.test(actor)) return NextResponse.json({ error: "Actor must look like username/actor-name." }, { status: 400 });
  const queries = (Array.isArray(b.queries) ? b.queries : []).map((q) => String(q).trim()).filter(Boolean).slice(0, 12);
  if (!queries.length) return NextResponse.json({ error: "Add at least one search phrase." }, { status: 400 });
  const max = Math.min(200, Math.max(5, Math.round(Number(b.max) || 30)));
  let input: unknown;
  try { input = JSON.parse(b.input ?? ""); } catch { return NextResponse.json({ error: "The actor input is not valid JSON." }, { status: 400 }); }
  if (!input || typeof input !== "object" || Array.isArray(input)) return NextResponse.json({ error: "The actor input must be a JSON object." }, { status: 400 });
  if (!JSON.stringify(input).includes("{{query}}")) return NextResponse.json({ error: "The actor input must contain {{query}} where the search phrase goes." }, { status: 400 });

  const { error } = await ctx.supabase.from("hunt_platform").update({
    posts_actor_id: actor, posts_queries: queries, posts_max: max, posts_input: input, updated_at: new Date().toISOString(),
  }).eq("id", 1);
  if (error) return NextResponse.json({ error: "Could not save." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
