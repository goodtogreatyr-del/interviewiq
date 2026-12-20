import { NextResponse } from "next/server";
import { ownerContext } from "@/lib/hunt/owner";
import { domainOf, normUrl, pageMentions, parseJsonBlock, webAsk } from "@/lib/hunt/websearch";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Found = { name?: string; website?: string; sector?: string; hq?: string; round?: string; amount?: string; date?: string; india_angle?: string; blurb?: string; source_url?: string };

const SECTORS = ["fintech and banking", "SaaS and enterprise software", "AI and deep tech", "D2C, consumer brands and retail", "healthtech and biotech", "logistics, mobility and supply chain", "edtech and HR tech", "manufacturing, climate and energy", "foreign companies announcing an India launch or India expansion"];

export async function POST(request: Request) {
  const ctx = await ownerContext();
  if (ctx instanceof NextResponse) return ctx;
  const body = (await request.json().catch(() => ({}))) as { sector?: number };
  const idx = Math.min(Math.max(Number(body.sector) || 0, 0), SECTORS.length - 1);

  const today = new Date();
  const cutoff = new Date(today);
  cutoff.setMonth(cutoff.getMonth() - 6);
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  const { data: known } = await ctx.supabase.from("hunt_startups").select("name, domain").limit(500);
  const knownNames = (known ?? []).map((k) => k.name as string).slice(0, 80);
  const knownDomains = new Set((known ?? []).map((k) => k.domain as string));

  const instructions = `You are a research assistant for a college placement cell. Today is ${iso(today)}. Use web search to find real, recent funding announcements. Never invent companies, amounts, dates or links. The website field must be the company's own homepage (search for it if the article does not give it), never the news site. Only include a company if you found a news article or press release about its funding dated between ${iso(cutoff)} and ${iso(today)}. Reply with ONLY a JSON object, no other text:
{"startups":[{"name":"","website":"https://the-company-own-homepage.com","sector":"","hq":"city, country","round":"Seed / Series A / ...","amount":"e.g. $5M or INR 40 crore","date":"YYYY-MM-DD","india_angle":"indian" or "foreign_entering_india","blurb":"one plain sentence on what the company does","source_url":"the exact URL of the funding article you read"}]}
Return up to 8 companies. "indian" means headquartered in India. "foreign_entering_india" means a non-Indian company that announced it is launching or expanding in India. If you find none, return {"startups":[]}.`;
  const input = `Find companies that raised funding in the last 6 months. Focus area: ${SECTORS[idx]}.${knownNames.length ? ` Skip these names, we already have them: ${knownNames.join(", ")}.` : ""}`;

  let answer;
  try { answer = await webAsk(instructions, input); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Search failed." }, { status: 502 }); }
  const parsed = parseJsonBlock<{ startups?: Found[] }>(answer.text);
  if (!parsed) return NextResponse.json({ error: "The research step did not return a usable list. Try again." }, { status: 502 });

  // Links the search tool did not report get a second check: the page must load and mention the company.
  const recheck = new Map<string, boolean>();
  await Promise.all((parsed.startups ?? []).map(async (s) => {
    const src = (s.source_url ?? "").trim();
    const name = (s.name ?? "").trim();
    if (/^https?:\/\//i.test(src) && name && !answer.cited.has(normUrl(src))) recheck.set(src, await pageMentions(src, name));
  }));

  const rows: Array<Record<string, unknown>> = [];
  let skipped = 0;
  const why: Record<string, number> = {};
  const sample: unknown[] = [];
  const seen = new Set<string>();
  for (const s of parsed.startups ?? []) {
    const name = (s.name ?? "").trim();
    const domain = s.website ? domainOf(s.website) : null;
    const date = (s.date ?? "").trim();
    const dateOk = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= iso(cutoff) && date <= iso(today);
    const src = (s.source_url ?? "").trim();
    // the article must be one the search actually read, or a page that loads and names the company; otherwise it may be invented
    const srcOk = /^https?:\/\//i.test(src) && (answer.cited.has(normUrl(src)) || recheck.get(src) === true);
    if (!name || !domain || !dateOk || !srcOk || knownDomains.has(domain) || seen.has(domain)) {
      skipped += 1;
      const reason = !name ? "no name" : !domain ? "no website" : !dateOk ? "date outside last 6 months" : !srcOk ? "news link not opened by search" : "already have it";
      why[reason] = (why[reason] ?? 0) + 1;
      if (sample.length < 3) sample.push({ name, website: s.website ?? null, date, src });
      continue;
    }
    seen.add(domain);
    rows.push({
      name: name.slice(0, 120), domain, website: `https://${domain}`, sector: (s.sector ?? "").slice(0, 80) || null, hq: (s.hq ?? "").slice(0, 80) || null,
      india_angle: s.india_angle === "foreign_entering_india" ? "foreign_entering_india" : "indian",
      funding_round: (s.round ?? "").slice(0, 40) || null, funding_amount: (s.amount ?? "").slice(0, 40) || null, funding_date: date,
      source_url: src.slice(0, 500), blurb: (s.blurb ?? "").slice(0, 300) || null,
    });
  }
  if (rows.length) {
    const { error } = await ctx.supabase.from("hunt_startups").upsert(rows, { onConflict: "domain", ignoreDuplicates: true });
    if (error) return NextResponse.json({ error: "Found companies but could not save them." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, added: rows.length, skipped, why, citedCount: answer.cited.size, sample, sector: SECTORS[idx], sectors: SECTORS.length });
}
