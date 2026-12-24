// What one student search costs at most, in US dollars, from the Apify price pages (24 Dec 2026).
const PRICE: Record<string, { job: number; start: number }> = {
  naukri: { job: 0.00035, start: 0.0009 }, linkedin: { job: 0.001, start: 0.0001 }, iimjobs: { job: 0.005, start: 0.001 },
};
export function searchCost(sources: Array<{ kind: string; enabled: boolean; search_max: number }>): number {
  return sources.reduce((sum, s) => { const p = PRICE[s.kind]; return p && s.enabled ? sum + p.start + p.job * s.search_max : sum; }, 0);
}
