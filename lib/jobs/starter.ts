// Popular entry roles for MBA students, and what one pull costs at most.
export const STARTER_ROLES: Array<{ keyword: string; management: boolean }> = [
  { keyword: "Marketing executive", management: true },
  { keyword: "Digital marketing executive", management: false },
  { keyword: "Sales executive", management: false },
  { keyword: "Business development executive", management: false },
  { keyword: "Financial analyst", management: true },
  { keyword: "Relationship manager", management: false },
  { keyword: "HR executive", management: false },
  { keyword: "Operations executive", management: false },
  { keyword: "Business analyst", management: true },
  { keyword: "Management trainee", management: true },
];

// US dollars per job and per start on the Apify price pages (24 Dec 2026).
const PRICE: Record<string, { job: number; start: number }> = {
  naukri: { job: 0.00035, start: 0.0009 }, linkedin: { job: 0.001, start: 0.0001 }, iimjobs: { job: 0.005, start: 0.001 },
};
type PlanLike = { portals: string[]; cities: string[]; max_jobs: number; management_flag: boolean };
type SourceLike = { kind: string; enabled: boolean; only_flagged: boolean };

export function pullEstimate(plans: PlanLike[], sources: SourceLike[]): { jobs: number; dollars: number } {
  let jobs = 0, dollars = 0;
  for (const p of plans) for (const s of sources) {
    const price = PRICE[s.kind];
    if (!price || !s.enabled || !p.portals.includes(s.kind) || (s.only_flagged && !p.management_flag)) continue;
    const runs = s.kind === "linkedin" ? Math.max(1, p.cities.length) : 1;
    const n = runs * Math.max(5, Math.ceil(p.max_jobs / runs));
    jobs += n; dollars += n * price.job + runs * price.start;
  }
  return { jobs, dollars };
}
