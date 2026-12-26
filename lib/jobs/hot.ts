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

import { isForeignPlace, normCity } from "./mappers";

export type Preset = { key: string; label: string; terms: string[]; aliases: string[] };

const HIRING_SHORT = '(hiring OR vacancy OR "job opening" OR "share your CV")';
const HIRING_3 = '(hiring OR vacancy OR "job opening")';
const HIRING_FULL = '(hiring OR vacancy OR "job opening" OR openings OR "share your CV" OR "apply now")';

// six role phrases each, sent as two short searches of three (one long search returns nothing on LinkedIn)
export const PRESETS: Preset[] = [
  { key: "sales", label: "Sales", terms: ["sales executive", "business development", "BDE", "sales manager", "inside sales", "field sales"], aliases: ["sales", "business development executive", "bd", "sales officer", "key account manager"] },
  { key: "marketing", label: "Marketing", terms: ["marketing executive", "digital marketing", "marketing associate", "brand manager", "social media marketing", "marketing manager"], aliases: ["marketing", "brand", "social media", "seo", "content marketing", "performance marketing"] },
  { key: "operations", label: "Operations", terms: ["operations executive", "supply chain", "logistics", "operations manager", "procurement", "operations analyst"], aliases: ["operations", "ops", "supply chain executive", "warehouse", "vendor management"] },
  { key: "finance", label: "Finance", terms: ["finance executive", "financial analyst", "accounts executive", "finance manager", "accountant", "accounts manager"], aliases: ["finance", "accounts", "accounting", "fp&a", "audit", "taxation"] },
  { key: "hr", label: "HR", terms: ["HR executive", "talent acquisition", "HR generalist", "recruiter", "HR manager", "HR business partner"], aliases: ["hr", "human resources", "recruitment", "hrbp", "payroll"] },
  { key: "consulting", label: "Consulting & strategy", terms: ["consultant", "business analyst", "strategy analyst", "management consultant", "associate consultant", "strategy consultant"], aliases: ["consulting", "strategy", "business analysis"] },
  { key: "analytics", label: "Data & analytics", terms: ["data analyst", "analytics", "MIS executive", "business intelligence", "Power BI", "data analytics"], aliases: ["data", "mis", "analyst", "bi analyst", "sql", "tableau"] },
  { key: "banking", label: "Banking & BFSI", terms: ["relationship manager", "credit analyst", "banking", "wealth manager", "credit manager", "branch banking"], aliases: ["bfsi", "bank", "credit", "loan", "insurance", "wealth", "investment banking"] },
  { key: "product", label: "Product", terms: ["product manager", "associate product manager", "product analyst", "product owner", "APM", "product management"], aliases: ["product", "apm"] },
  { key: "tech", label: "Tech", terms: ["software engineer", "software developer", "developer", "full stack developer", "python developer", "java developer"], aliases: ["it", "software", "sde", "programmer", "full stack", "web developer"] },
];

const quote = (t: string) => (/\s/.test(t) ? `"${t}"` : t);

// ---- location: India only. Most hiring posts name no place, so without a city the search carries no location word and
// foreign posts are dropped afterwards in code; with a city, the city name is part of the search ----
export type City = { name: string; key: string };
const CITY_TERMS: Record<string, string[]> = { Bangalore: ["Bangalore", "Bengaluru"], Gurugram: ["Gurugram", "Gurgaon"], Delhi: ["Delhi", "NCR"], "Delhi NCR": ["Delhi", "NCR"] };

export function parseCity(raw: string | null | undefined): City | null | { error: string } {
  const cleaned = (raw ?? "").replace(/[^\p{L} ]/gu, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  if (cleaned.length < 3 || cleaned.length > 30) return { error: "Type a city in India, for example Pune." };
  if (isForeignPlace(cleaned)) return { error: "Job Search shows jobs in India only. Type an Indian city." };
  const name = normCity(cleaned);
  return { name, key: name.toLowerCase().replace(/\s+/g, "-") };
}

// How many OR operators a query may hold stays at 5 or fewer: every extra OR makes LinkedIn's search stricter
// (the long query tried earlier returned nothing). So with a city the hiring words are trimmed to make room.
function buildQuery(core: string, wide: boolean, city: City | null): string {
  // no city: location is NOT put in the query, because most hiring posts never name a place and would be missed
  if (!city) return `${core} ${wide ? HIRING_FULL : HIRING_SHORT}`;
  const t = CITY_TERMS[city.name];
  if (t) return `${core} ${HIRING_3} (${t.map(quote).join(" OR ")})`;
  return `${core} ${HIRING_SHORT} ${quote(city.name)}`;
}
const suffix = (city: City | null) => (city ? `@${city.key}` : "");
const labelWith = (label: string, city: City | null) => (city ? `${label} · ${city.name}` : label);
// one search per three role phrases, one per line; the database sends each line to LinkedIn as its own search
export const presetQuery = (p: Preset, city: City | null = null) => [p.terms.slice(0, 3), p.terms.slice(3, 6)].filter((t) => t.length).map((t) => buildQuery(`(${t.map(quote).join(" OR ")})`, false, city)).join("\n");

// The blue "Narrow down" box: which saved posts fit what the student typed, and how well.
// The post's title decides: a word counts when the title has it or, for a field word such as "sales", one of the
// field's own role words ("BDE", "business development"). A post whose title fits nothing still counts only when its
// text has the whole phrase typed (a company such as "HDFC" is usually named only in the text).
export function narrowMatcher(raw: string): ((title: string, text: string) => number) | null {
  const GENERIC = new Set(["executive", "manager", "officer", "associate", "specialist", "staff", "trainee", "lead", "senior", "junior"]);
  const phrase = cleanKeyword(raw).toLowerCase();
  const toks = tokensOf(phrase).filter((t) => !GENERIC.has(t));
  if (!toks.length) return null;
  const has = (text: string, w: string) => new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i").test(text);
  const groups = toks.map((t) => {
    const p = PRESETS.find((x) => [x.key, x.label.toLowerCase(), ...x.aliases].some((a) => keyOf(a) === t));
    return [t, ...(p ? [...p.terms, ...p.aliases].map((x) => x.toLowerCase()) : [])];
  });
  return (title: string, text: string) => {
    const inTitle = groups.filter((g) => g.some((w) => has(title, w))).length;
    const whole = phrase.length >= 3 && has(`${title} ${text}`, phrase);
    return inTitle ? inTitle * 10 + (has(title, phrase) ? 5 : 0) + (whole ? 1 : 0) : whole ? 3 : 0;
  };
}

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

// A typed keyword reuses a domain's saved posts only when that domain's search really asked LinkedIn for it:
// its name or one of its search phrases. Aliases ("seo", "data") are never searched, so "SEO" or "data annotation"
// get their own search instead of showing Marketing or Data & analytics posts that do not answer them.
const presetKeys = PRESETS.map((p) => ({ preset: p, keys: new Set([p.label, p.key, ...p.terms].map(keyOf).filter(Boolean)) }));
// "digital marketing executive" contains the search phrase "digital marketing", so the Marketing posts already answer it.
// Only phrases of two words or more count here: "analytics" alone must not swallow "marketing analytics".
const coveredBy = (toks: string[]) => presetKeys.find(({ preset }) => preset.terms.map(keyOf).some((k) => {
  const kt = k.split(" ");
  return kt.length >= 2 && kt.every((t) => toks.includes(t)) && toks.length <= kt.length + 1;
}))?.preset;

export type Resolved = { key: string; label: string; query: string; terms: string[]; presetKey: string | null; reusedFrom: string | null; city: City | null };

export function presetByKey(key: string): Preset | undefined {
  return PRESETS.find((p) => p.key === key);
}
export function resolvePreset(p: Preset, city: City | null = null): Resolved {
  return { key: `preset:${p.key}${suffix(city)}`, label: labelWith(p.label, city), query: presetQuery(p, city), terms: p.terms.map((t) => t.toLowerCase()), presetKey: p.key, reusedFrom: null, city };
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
export function resolveCustom(raw: string, existing: Array<{ query_key: string; label: string }>, city: City | null = null): Resolved | { error: string } {
  const cleaned = cleanKeyword(raw);
  const toks = tokensOf(cleaned);
  if (cleaned.length < 2 || toks.length === 0 || toks.every((t) => /^\d+$/.test(t))) return { error: "Type a role or field, for example “customer success” or “retail operations”." };
  const key = toks.join(" ");
  for (const { preset, keys } of presetKeys) {
    if (keys.has(key)) return { ...resolvePreset(preset, city), reusedFrom: preset.label };
  }
  const covering = coveredBy(toks);
  if (covering) return { ...resolvePreset(covering, city), reusedFrom: covering.label };
  for (const e of existing) {
    if (e.query_key.startsWith("preset:")) continue;
    const base = e.query_key.split("@")[0];
    const other = base.replace(/^custom:/, "").split(" ");
    if (other.join(" ") === key || (toks.length >= 2 && other.length >= 2 && jaccard(toks, other) >= 0.8)) {
      const baseLabel = e.label.split(" · ")[0];
      return { key: `${base}${suffix(city)}`, label: labelWith(baseLabel, city), query: buildQuery(quote(baseLabel.toLowerCase()), true, city), terms: [baseLabel.toLowerCase()], presetKey: null, reusedFrom: baseLabel, city };
    }
  }
  const phrase = cleaned.toLowerCase();
  const label = cleaned.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  return { key: `custom:${key}${suffix(city)}`, label: labelWith(label, city), query: buildQuery(quote(phrase), true, city), terms: [phrase], presetKey: null, reusedFrom: null, city };
}
