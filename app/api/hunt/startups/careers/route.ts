import { NextResponse } from "next/server";
import { ownerContext } from "@/lib/hunt/owner";
import { domainOf, normUrl, parseJsonBlock, webAsk } from "@/lib/hunt/websearch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Role = { title?: string; location?: string; url?: string };
const ATS = /(lever\.co|greenhouse\.io|ashbyhq\.com|workable\.com|keka\.com|zohorecruit|zoho\.com|smartrecruiters\.com|breezy\.hr|recruitee\.com|freshteam\.com|darwinbox\.in|darwinbox\.com|linkedin\.com\/company|wellfound\.com|naukri\.com|instahyre\.com|cutshort\.io|hirist\.tech)/i;

export async function POST(request: Request) {
  const ctx = await ownerContext();
  if (ctx instanceof NextResponse) return ctx;
  const { id } = (await request.json().catch(() => ({}))) as { id?: string };
  if (!id) return NextResponse.json({ error: "Missing company." }, { status: 400 });
  const { data: co } = await ctx.supabase.from("hunt_startups").select("id, name, domain, website").eq("id", id).maybeSingle();
  if (!co) return NextResponse.json({ error: "Company not found." }, { status: 404 });
  const domain = co.domain as string;

  const instructions = `You are a research assistant for a college placement cell. Use web search to find the official careers or jobs page of the company and its CURRENT openings that a fresh graduate could apply for (fresher, graduate, trainee, intern, entry-level, or 0-2 years of experience). Never invent roles or links; only list roles you actually saw. Reply with ONLY a JSON object:
{"careers_url":"official careers page URL or null","roles":[{"title":"","location":"","url":"direct link to the role or the careers page"}]}
Return at most 8 roles. If the company has a careers page but no fresher roles, return it with an empty roles list. If you cannot find any careers page, return {"careers_url":null,"roles":[]}.`;
  let answer;
  try { answer = await webAsk(instructions, `Company: ${co.name}. Website: ${co.website}. Find its careers page and fresher-friendly openings.`); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Search failed." }, { status: 502 }); }
  const parsed = parseJsonBlock<{ careers_url?: string | null; roles?: Role[] }>(answer.text);
  if (!parsed) return NextResponse.json({ error: "No usable answer. Try again." }, { status: 502 });

  const ok = (u: string | undefined | null) => {
    if (!u || !/^https?:\/\//i.test(u)) return false;
    const d = domainOf(u);
    return Boolean(d && (d === domain || d.endsWith(`.${domain}`) || ATS.test(u) || answer.cited.has(normUrl(u))));
  };
  const careers = ok(parsed.careers_url) ? (parsed.careers_url as string).slice(0, 500) : null;
  const roles = (parsed.roles ?? [])
    .filter((r) => r.title && ok(r.url))
    .map((r) => ({ title: String(r.title).slice(0, 120), location: String(r.location ?? "").slice(0, 80), url: String(r.url).slice(0, 500) }))
    .slice(0, 8);
  const status = roles.length ? "found" : careers ? "none_listed" : "not_found";
  const { error } = await ctx.supabase.from("hunt_startups").update({ careers_url: careers, jobs: roles, jobs_status: status, jobs_checked_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: "Could not save." }, { status: 500 });
  return NextResponse.json({ ok: true, status, roles: roles.length });
}
