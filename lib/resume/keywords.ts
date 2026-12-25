import type { createClient } from "@/lib/supabase/server";
import { searchWords } from "@/lib/jobs/board";
import { categorize } from "@/lib/jobs/mappers";
import { knownIn } from "@/lib/resume/truth";

type Client = Awaited<ReturnType<typeof createClient>>;
export type RoleKeywords = { words: string[]; jobs: number }; // jobs = how many real jobs they were counted from; 0 = general list

// Used only when too few saved jobs name their skills for this role.
const GENERAL: Record<string, string[]> = {
  marketing: ["Digital marketing", "Social media marketing", "Market research", "Campaign management", "SEO", "Content creation", "Google Analytics", "Brand promotion", "Lead generation", "Email marketing", "Excel", "Communication skills"],
  sales: ["Business development", "Lead generation", "Negotiation", "Client relationship management", "Cold calling", "Field sales", "B2B sales", "CRM", "Sales reporting", "Target achievement", "Excel", "Communication skills"],
  finance: ["Financial analysis", "Financial modelling", "Excel", "Accounting", "Budgeting", "Forecasting", "MIS reporting", "Reconciliation", "Tally", "GST", "Ratio analysis", "Valuation"],
  hr: ["Recruitment", "Talent acquisition", "Screening", "Onboarding", "Employee engagement", "HR operations", "Payroll", "Interview coordination", "HRMS", "Excel", "Communication skills"],
  operations: ["Process improvement", "Supply chain management", "Inventory management", "Vendor management", "Logistics", "MIS reporting", "Data analysis", "Project coordination", "Excel", "Stakeholder management", "Quality control"],
  it: ["SQL", "Excel", "Power BI", "Python", "Data analysis", "Data visualization", "Dashboards", "Reporting", "Problem solving", "Stakeholder management"],
  other: ["Excel", "Data analysis", "Reporting", "Project coordination", "Customer service", "Presentation skills", "Communication skills", "Problem solving", "Teamwork"],
};
// too general to help a resume, or not a skill
const SKIP = new Set(["digital", "media", "office", "development", "executive", "management", "marketing", "sales", "finance", "operations", "business", "company", "client", "clients", "work", "manager", "hindi", "english", "graduate", "mba", "fresher", "freshers", "job", "hr", "male", "female", "walk in", "walkin", "immediate joiner", "field", "brand", "email", "media marketing", "campaign", "campaigns", "social", "promotion", "online", "market", "service", "customer", "product", "project", "team", "artificial intelligence", "it", "bpo", "good", "basic"]);

// What employers ask for in this role, counted from the jobs on our own board.
export async function roleKeywords(supabase: Client, role: string): Promise<RoleKeywords> {
  let query = supabase.from("jobs").select("skills").neq("portal", "linkedin_post").neq("skills", "{}");
  for (const w of searchWords(role)) query = query.filter("search_text", "imatch", w);
  const { data } = await query.order("first_seen", { ascending: false }).limit(200);
  const roleName = role.trim().toLowerCase();
  const seen = new Map<string, { text: string; n: number }>();
  for (const row of data ?? []) {
    for (const raw of new Set(((row.skills ?? []) as string[]).map((s) => s.trim()))) {
      const key = raw.toLowerCase();
      if (key.length < 2 || SKIP.has(key) || key === roleName || key.includes("executive")) continue;
      const old = seen.get(key);
      seen.set(key, { text: old?.text ?? raw, n: (old?.n ?? 0) + 1 });
    }
  }
  const ranked = [...seen.values()].filter((x) => x.n >= 2).sort((a, b) => b.n - a.n || a.text.localeCompare(b.text));
  // "Social media" adds nothing next to "Social media marketing"
  const kept = ranked.filter((x) => !ranked.some((y) => y !== x && ` ${y.text.toLowerCase()} `.includes(` ${x.text.toLowerCase()} `)));
  if ((data?.length ?? 0) >= 8 && kept.length >= 6) return { words: kept.slice(0, 16).map((x) => x.text), jobs: data!.length };
  return { words: GENERAL[categorize(role, [])] ?? GENERAL.other, jobs: 0 };
}

// What one job post asks for: its own skill tags (without the empty ones) and the usual words of any field that its text uses.
const EVERY = [...new Set(Object.values(GENERAL).flat())];
export function jobTerms(job: { skills: string[] | null; description: string | null; title: string }): string[] {
  const tags = (job.skills ?? []).map((s) => s.trim()).filter((s) => s.length > 2 && s.length <= 40 && !SKIP.has(s.toLowerCase()) && !/executive|activities|\bjobs?\b/i.test(s));
  const text = `${job.title} ${job.description ?? ""} ${tags.join(" ")}`;
  const found = EVERY.filter((w) => knownIn(w, text));
  const all = [...tags, ...found];
  return all.filter((w, i) => all.findIndex((x) => x.toLowerCase() === w.toLowerCase()) === i).filter((w) => !all.some((y) => y !== w && y.length > w.length && ` ${y.toLowerCase()} `.includes(` ${w.toLowerCase()} `))).slice(0, 15);
}
