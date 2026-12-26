// Names and rules shared by the job pages.
export const REGULAR_PORTALS = ["naukri", "linkedin", "iimjobs"];
export const PORTAL_NAMES: Record<string, string> = { naukri: "Naukri", linkedin: "LinkedIn", iimjobs: "iimjobs", linkedin_post: "LinkedIn post" };
export const FIELD_NAMES: Record<string, string> = { it: "Tech", finance: "Finance", marketing: "Marketing", hr: "HR", sales: "Sales", operations: "Operations", other: "Other" };
export const MAX_SELECTED = 15;
export const FRESH_DAYS = 7; // the Regular jobs board shows nothing older; jobs_board_facets() counts by the same rule

export type Facets = { portals: Record<string, { jobs: number; experience: number; salary: number }>; cities: string[] };
export function toFacets(raw: unknown): Facets {
  const v = (raw ?? {}) as Partial<Facets>;
  return { portals: v.portals && typeof v.portals === "object" ? v.portals : {}, cities: Array.isArray(v.cities) ? v.cities : [] };
}

// A filter is offered only when the portal's own jobs carry that detail. At least half of them must have it.
export function supportOf(f: Facets, portal: string): { experience: boolean; salary: boolean } {
  const enough = (p: string, key: "experience" | "salary") => { const x = f.portals[p]; return x && x.jobs > 0 ? x[key] / x.jobs >= 0.5 : !(p === "linkedin" && key === "experience"); };
  const list = portal ? [portal] : REGULAR_PORTALS;
  return { experience: list.some((p) => enough(p, "experience")), salary: list.some((p) => enough(p, "salary")) };
}

const FILLER = new Set(["job", "jobs", "hiring", "vacancy", "vacancies", "opening", "openings", "fresher", "freshers", "for", "in", "at", "a", "an", "the", "and", "or", "of", "to", "with"]);
// "marketing analyst" becomes two word-start patterns, so "HR" does not match "through" and word order does not matter.
export function searchWords(q: string): string[] {
  return q.toLowerCase().split(/\s+/).filter((w) => !FILLER.has(w)).filter((w) => /[\p{L}\p{N}]/u.test(w)).slice(0, 6).map((w) => `\\m${w.replace(/^[^\p{L}\p{N}]+/u, "").replace(/[.,&-]+$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
}
// Every word in the title or the company name. Used first, so that "marketing executive" shows marketing executives
// before jobs that only mention marketing somewhere in the details.
export const titleFilters = (words: string[]) => words.map((w) => { const v = `"${w.replace(/\\/g, "\\\\")}"`; return `title.imatch.${v},company.imatch.${v}`; });
// The jobs a wider search adds after the title matches.
export const notInTitle = (words: string[]) => `not.and(${titleFilters(words).map((f) => `or(${f})`).join(",")})`;
export const uuidList = (v: string) => [...new Set(v.split(",").filter((x) => /^[0-9a-f-]{36}$/i.test(x)))].slice(0, MAX_SELECTED);

// role: what the student searched, so the right resume is asked for. from: the search to go back to.
export const applyHref = (ids: string[], role = "", from = "") => `/jobs/apply?${new URLSearchParams({ ids: ids.join(","), ...(role && { role }), ...(from && { from }) }).toString()}`;
export const insideJobs = (v: string | undefined) => (v && /^\/(jobs|opportunities)(\/|\?|$)/.test(v) ? v : null); // only our own job pages (Job Search and Opportunity Hub)
