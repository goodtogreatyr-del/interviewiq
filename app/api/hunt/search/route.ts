import { NextResponse } from "next/server";
import { collegeApolloKey, huntContext } from "@/lib/hunt/auth";
import { apollo, SENIORITIES, SIZE_OPTIONS, type ApolloPerson } from "@/lib/hunt/apollo";

export const dynamic = "force-dynamic";

const list = (v: unknown, max = 20): string[] =>
  Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, max) : [];

export async function POST(request: Request) {
  const ctx = await huntContext();
  if (ctx instanceof NextResponse) return ctx;
  const key = await collegeApolloKey(ctx);
  if (key instanceof NextResponse) return key;

  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const titles = list(b.titles);
  const domains = list(b.domains, 5).map((d) => d.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, ""));
  if (!titles.length) return NextResponse.json({ error: "Enter at least one job title, for example CHRO." }, { status: 400 });
  const page = Math.min(Math.max(Number(b.page) || 1, 1), 50);
  const perPage = Math.min(Math.max(Number(b.perPage) || 25, 5), 50);

  const body: Record<string, unknown> = { person_titles: titles, page, per_page: perPage };
  const seniorities = list(b.seniorities).filter((s) => SENIORITIES.includes(s));
  if (seniorities.length) body.person_seniorities = seniorities;
  const sizes = list(b.sizes).filter((s) => SIZE_OPTIONS.includes(s));
  if (sizes.length) body.organization_num_employees_ranges = sizes;
  const locations = list(b.locations);
  if (!domains.length) body.person_locations = locations.length ? locations : ["India"];
  const hiring = list(b.hiringFor);
  if (hiring.length) body.q_organization_job_titles = hiring;
  if (domains.length) body.q_organization_domains_list = domains;
  // Apollo's people search has no company-name filter of its own; a company name in the keywords finds the people
  // who work there ("chairman" + "JIMS" gives the chairmen of the JIMS institutes)
  const keywords = typeof b.keywords === "string" ? b.keywords.trim().slice(0, 120) : "";
  const company = typeof b.company === "string" ? b.company.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const q = [company, keywords].filter(Boolean).join(" ");
  if (q) body.q_keywords = q;

  const res = await apollo<{ people?: ApolloPerson[]; contacts?: ApolloPerson[]; total_entries?: number; pagination?: { total_entries?: number } }>(
    key, "POST", "/mixed_people/api_search", body
  );
  if (!res.ok) {
    const advanced = /advanced|upgrade|free plan/i.test(JSON.stringify(res.data));
    return NextResponse.json({ error: advanced ? "Your Apollo plan does not allow this filter (the 'company is hiring for' filter needs a paid Apollo plan). Remove it, or upgrade Apollo." : res.error }, { status: 400 });
  }

  const people = [...(res.data.people ?? []), ...(res.data.contacts ?? [])];
  const seen = new Set<string>();
  const unique = people.filter((p) => p?.id && !seen.has(p.id) && seen.add(p.id));

  const ids = unique.map((p) => p.id);
  const { data: saved } = ids.length
    ? await ctx.supabase.from("hunt_contacts").select("apollo_person_id, email, phone, phone_status").eq("college_id", ctx.collegeId).in("apollo_person_id", ids)
    : { data: [] as Array<{ apollo_person_id: string; email: string | null; phone: string | null; phone_status: string }> };
  const savedMap = new Map((saved ?? []).map((s) => [s.apollo_person_id as string, s]));

  const out = unique.map((p) => {
    const s = savedMap.get(p.id);
    return {
      id: p.id,
      name: [p.first_name, p.last_name ?? p.last_name_obfuscated].filter(Boolean).join(" ") || p.name || "—",
      title: p.title ?? "",
      company: p.organization?.name ?? "",
      hasEmail: Boolean(p.has_email ?? p.email),
      hasPhone: p.has_direct_phone === true || p.has_direct_phone === "Yes",
      revealed: Boolean(s),
      phoneDone: Boolean(s && s.phone_status !== "none"),
      email: s?.email ?? null,
      phone: s?.phone ?? null,
    };
  });

  const total = res.data.total_entries ?? res.data.pagination?.total_entries ?? out.length;
  return NextResponse.json({ ok: true, total, page, people: out });
}
