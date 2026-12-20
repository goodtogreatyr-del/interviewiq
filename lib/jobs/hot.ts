// Hot tab: LinkedIn hiring-post searches.
//
// Query design (researched, then checked against what already ran for this product):
//  * LinkedIn Boolean: operators AND / OR / NOT must be CAPITALS, phrases go in straight quotes, groups in ( ).
//    No wildcards. Quotes bind first, then brackets, NOT, AND, OR.
//  * LinkedIn limits how many operators one search may use. The long AND ... NOT (...) query used earlier returned
//    nothing, while a role plus a short OR group of hiring phrases returned posts. So every query here is
//    "(role words joined by OR) (hiring words joined by OR)": 5 OR operators at most, no NOT, and a space for AND.
//  * Job-seeker posts ("open to work") are removed in code after the fetch, not in the query.
//  * The role words are the words recruiters actually write in an opening post ("sales executive", "BDE",
//    "management trainee"); each preset uses the three that catch the most posts for that field.

export type Preset = { key: string; label: string; terms: string[]; aliases: string[] };

const HIRING_SHORT = '(hiring OR vacancy OR "job opening" OR "share your CV")';
const HIRING_FULL = '(hiring OR vacancy OR "job opening" OR openings OR "share your CV" OR "apply now")';

export const PRESETS: Preset[] = [
  { key: "sales", label: "Sales", terms: ["sales executive", "business development", "BDE"], aliases: ["sales", "sales manager", "business development executive", "inside sales", "field sales", "bd"] },
  { key: "marketing", label: "Marketing", terms: ["marketing executive", "digital marketing", "marketing associate"], aliases: ["marketing", "brand", "brand manager", "social media", "seo", "content marketing"] },
  { key: "operations", label: "Operations", terms: ["operations executive", "supply chain", "logistics"], aliases: ["operations", "operations manager", "ops", "procurement", "supply chain executive"] },
  { key: "finance", label: "Finance", terms: ["finance executive", "financial analyst", "accounts executive"], aliases: ["finance", "accounts", "accountant", "accounting", "fp&a", "audit"] },
  { key: "hr", label: "HR", terms: ["HR executive", "talent acquisition", "HR generalist"], aliases: ["hr", "human resources", "recruiter", "hr manager", "recruitment"] },
  { key: "management-trainee", label: "Management trainee", terms: ["management trainee", "graduate trainee", "MBA"], aliases: ["management trainee", "mt", "gt", "graduate engineer trainee", "mba fresher", "mba freshers", "pgdm"] },
  { key: "consulting", label: "Consulting & strategy", terms: ["consultant", "business analyst", "strategy analyst"], aliases: ["consulting", "strategy", "business analysis", "associate consultant"] },
  { key: "analytics", label: "Data & analytics", terms: ["data analyst", "analytics", "MIS executive"], aliases: ["data", "mis", "analyst", "business intelligence", "bi analyst", "power bi"] },
  { key: "banking", label: "Banking & BFSI", terms: ["relationship manager", "credit analyst", "banking"], aliases: ["bfsi", "bank", "credit", "loan", "insurance", "wealth", "investment banking"] },
  { key: "product", label: "Product", terms: ["product manager", "associate product manager", "product analyst"], aliases: ["product", "apm", "product management"] },
  { key: "tech", label: "Tech", terms: ["software engineer", "software developer", "developer"], aliases: ["it", "software", "sde", "programmer", "full stack", "python developer", "java developer", "web developer"] },
];

const quote = (t: string) => (/\s/.test(t) ? `"${t}"` : t);
export const presetQuery = (p: Preset) => `(${p.terms.map(quote).join(" OR ")}) ${HIRING_SHORT}`;

// ---- normalising a typed keyword so repeats of the same search are recognised ----

const STOP = new Set(["job", "jobs", "hiring", "hire", "vacancy", "vacancies", "opening", "openings", "opportunity", "opportunities", "for", "in", "at", "a", "an", "the", "and", "or", "not", "of", "to", "fresher", "freshers", "post", "posts", "urgent", "required", "wanted", "need", "needed", "role", "roles", "position", "positions", "work", "with", "my", "me", "i", "want", "looking"]);
const EXPAND: Record<string, string> = { exec: "executive", execs: "executive", mgr: "manager", asst: "assistant", ops: "operations", fin: "finance", bde: "business development executive", sde: "software developer", devs: "developer", dev: "developer" };

export function tokensOf(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().replace(/[^a-z0-9+#&\s-]/g, " ").replace(/[-&]/g, " ").split(/\s+/)) {
    if (!raw) continue;
    const expanded = (EXPAND[raw] ?? raw).split(/\s+/);
    for (let w of expanded) {
      if (STOP.has(w) || w.length < 2) continue;
      if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
      out.push(w);
    }
  }
  return [...new Set(out)].sort();
}
export const keyOf = (text: string) => tokensOf(text).join(" ");

const presetKeys = PRESETS.map((p) => ({ preset: p, keys: new Set([p.label, p.key, ...p.aliases, ...p.terms].map(keyOf).filter(Boolean)) }));
// "digital marketing executive" contains the preset phrase "digital marketing", so the Marketing posts already answer it
const coveredBy = (toks: string[]) => presetKeys.find(({ keys }) => [...keys].some((k) => {
  const kt = k.split(" ");
  return kt.every((t) => toks.includes(t)) && toks.length <= kt.length + 1;
}))?.preset;

export type Resolved = { key: string; label: string; query: string; terms: string[]; presetKey: string | null; reusedFrom: string | null };

export function presetByKey(key: string): Preset | undefined {
  return PRESETS.find((p) => p.key === key);
}
export function resolvePreset(p: Preset): Resolved {
  return { key: `preset:${p.key}`, label: p.label, query: presetQuery(p), terms: p.terms.map((t) => t.toLowerCase()), presetKey: p.key, reusedFrom: null };
}

// Clean what a student typed: letters, digits and a few symbols only; Boolean words and brackets removed.
export function cleanKeyword(raw: string): string {
  return raw.replace(/[^\p{L}\p{N} +#&./-]/gu, " ").replace(/\b(AND|OR|NOT)\b/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
}

const jaccard = (a: string[], b: string[]) => {
  const A = new Set(a);
  const B = new Set(b);
  let both = 0;
  for (const x of A) if (B.has(x)) both += 1;
  return both / (A.size + B.size - both || 1);
};

// existing = searches this college has already run (query_key, label). A typed keyword that means the same as a preset
// or as an earlier search is mapped onto it, so the saved answer is reused instead of paying for a new fetch.
export function resolveCustom(raw: string, existing: Array<{ query_key: string; label: string }>): Resolved | { error: string } {
  const cleaned = cleanKeyword(raw);
  const toks = tokensOf(cleaned);
  if (cleaned.length < 2 || toks.length === 0 || toks.every((t) => /^\d+$/.test(t))) return { error: "Type a role or field, for example “customer success” or “retail operations”." };
  const key = toks.join(" ");
  for (const { preset, keys } of presetKeys) {
    if (keys.has(key)) return { ...resolvePreset(preset), reusedFrom: preset.label };
  }
  const covering = coveredBy(toks);
  if (covering) return { ...resolvePreset(covering), reusedFrom: covering.label };
  for (const e of existing) {
    if (e.query_key.startsWith("preset:")) continue;
    const other = e.query_key.replace(/^custom:/, "").split(" ");
    if (other.join(" ") === key || (toks.length >= 2 && other.length >= 2 && jaccard(toks, other) >= 0.8)) {
      return { key: e.query_key, label: e.label, query: `${quote(e.label.toLowerCase())} ${HIRING_FULL}`, terms: [e.label.toLowerCase()], presetKey: null, reusedFrom: e.label };
    }
  }
  const phrase = cleaned.toLowerCase();
  const label = cleaned.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return { key: `custom:${key}`, label, query: `${quote(phrase)} ${HIRING_FULL}`, terms: [phrase], presetKey: null, reusedFrom: null };
}
