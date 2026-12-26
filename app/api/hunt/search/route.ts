import { NextResponse } from "next/server";
import { collegeApolloKey, huntContext } from "@/lib/hunt/auth";
import { apollo, SENIORITIES, SIZE_OPTIONS, type ApolloPerson } from "@/lib/hunt/apollo";

export const dynamic = "force-dynamic";

// Short names people type for big Indian employers, as Apollo knows them
const ALIASES: Record<string, string> = {
  hul: "Unilever", "hindustan unilever": "Unilever", tcs: "Tata Consultancy Services", "l&t": "Larsen & Toubro", lnt: "Larsen & Toubro", sbi: "State Bank of India",
  "m&m": "Mahindra & Mahindra", "p&g": "Procter & Gamble", pg: "Procter & Gamble", "j&j": "Johnson & Johnson", ril: "Reliance Industries",
  iocl: "Indian Oil", bpcl: "Bharat Petroleum", hpcl: "Hindustan Petroleum", ntpc: "NTPC", bhel: "BHEL", hdfc: "HDFC Bank", icici: "ICICI Bank",
  kotak: "Kotak Mahindra Bank", hcl: "HCLTech", "hcl tech": "HCLTech", ey: "EY", kpmg: "KPMG", pwc: "PwC", bcg: "Boston Consulting Group",
};
// With a company and no job title: its HR team, the people who decide campus hiring
const HR_TITLES = ["CHRO", "Chief Human Resources Officer", "HR Head", "Head HR", "Head of Human Resources", "HR Director", "Talent Acquisition", "HR Business Partner", "HR Manager", "Campus Recruitment"];

const list = (v: unknown, max = 20): string[] =>
  Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, max) : [];

export async function POST(request: Request) {
  const ctx = await huntContext();
  if (ctx instanceof NextResponse) return ctx;
  const key = await collegeApolloKey(ctx);
  if (key instanceof NextResponse) return key;

  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  // "Wipro Limited" or "XYZ Pvt. Ltd." is stored by Apollo as "Wipro" or "XYZ": the legal ending is left out
  const typedCompany = typeof b.company === "string"
    ? b.company.replace(/\s+/g, " ").trim().slice(0, 80).replace(/[,.]?\s+(private|pvt\.?|limited|ltd\.?|llp|inc\.?|incorporated|corporation|corp\.?|co\.?)(\s+(private|pvt\.?|limited|ltd\.?))*\.?$/i, "").trim()
    : "";
  const company = ALIASES[typedCompany.toLowerCase()] ?? typedCompany;
  const typedTitles = list(b.titles);
  const titles = typedTitles.length ? typedTitles : company ? HR_TITLES : [];
  const domains = list(b.domains, 5).map((d) => d.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, ""));
  if (!titles.length) return NextResponse.json({ error: "Enter a job title (for example CHRO) or a company name." }, { status: 400 });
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
  const q = [company, keywords].filter(Boolean).join(" ");
  if (q) body.q_keywords = q;

  const res = await apollo<{ people?: ApolloPerson[]; contacts?: ApolloPerson[]; total_entries?: number; pagination?: { total_entries?: number } }>(
    key, "POST", "/mixed_people/api_search", body
  );
  if (!res.ok) {
    const advanced = /advanced|upgrade|free plan/i.test(JSON.stringify(res.data));
    return NextResponse.json({ error: advanced ? "The “Companies hiring now for these roles” filter is not available on the current plan. Clear that box and search again." : res.error }, { status: 400 });
  }

  let found = res.data;
  let note: string | null = !typedTitles.length && company ? `Showing the HR team at “${company}”. Add a job title above to look for someone else.` : null;
  // A company name gave nobody with these titles (a small company often has no "CHRO" or "HR Head"):
  // show the senior people Apollo has at that company instead, and say so
  const firstTotal = found.total_entries ?? found.pagination?.total_entries ?? (found.people?.length ?? 0) + (found.contacts?.length ?? 0);
  if (company && firstTotal === 0 && page === 1) {
    const { person_titles: _t, person_seniorities: _s, ...rest } = body;
    void _t; void _s;
    const wide = await apollo<typeof found>(key, "POST", "/mixed_people/api_search", { ...rest, person_seniorities: ["owner", "founder", "c_suite", "partner", "vp", "head", "director"] });
    const wideTotal = wide.ok ? wide.data.total_entries ?? wide.data.pagination?.total_entries ?? 0 : 0;
    if (wide.ok && wideTotal > 0) {
      found = wide.data;
      note = `Nobody at “${company}” has these job titles in Apollo, so its senior people (founders, CXOs, heads, directors) are shown instead.`;
    } else {
      note = `Apollo has no senior people listed for “${company}”${locations.length ? ` in ${locations.join(", ")}` : ""}. Check the spelling, try the short name (for example “TCS”), or set Location to India.`;
    }
  }
  const people = [...(found.people ?? []), ...(found.contacts ?? [])];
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

  const total = found.total_entries ?? found.pagination?.total_entries ?? out.length;
  return NextResponse.json({ ok: true, total, page, people: out, note });
}
