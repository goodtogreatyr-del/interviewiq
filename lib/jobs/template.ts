// Fills {{placeholders}} in an Apify input template.
// A value that is exactly "{{x}}" keeps the real type (number, array). Empty values are dropped,
// so an optional filter (for example experience) simply disappears from the request.

export type TemplateContext = {
  keyword: string;
  city: string;
  cities: string[];
  other_cities: string[];
  exp_min: number | null;
  exp_max: number | null;
  max_jobs: number;
  days: number;
  linkedin_date: string;
  posted_limit: string;
  // student search filters; empty means the actor is not asked to filter
  company: string;
  companies: string[];
  exp_level: number | null;
  salary_bands: string[];
};

export function buildContext(opts: {
  keyword: string;
  city: string;
  cities?: string[];
  expMin: number | null;
  expMax: number | null;
  maxJobs: number;
  days: number;
}): TemplateContext {
  const days = Math.max(1, opts.days);
  return {
    keyword: opts.keyword,
    city: opts.city,
    cities: opts.cities ?? (opts.city ? [opts.city] : []),
    other_cities: (opts.cities ?? []).filter((c) => c !== opts.city),
    exp_min: opts.expMin,
    exp_max: opts.expMax,
    max_jobs: opts.maxJobs,
    days,
    linkedin_date: days <= 1 ? "past24Hours" : days <= 7 ? "pastWeek" : "pastMonth",
    posted_limit: days <= 1 ? "24h" : days <= 7 ? "week" : "month",
    company: "",
    companies: [],
    exp_level: null,
    salary_bands: []
  };
}

const WHOLE = /^\{\{\s*(\w+)\s*\}\}$/;
const PART = /\{\{\s*(\w+)\s*\}\}/g;

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

function fill(value: unknown, ctx: Record<string, unknown>): unknown {
  if (typeof value === "string") {
    const whole = value.match(WHOLE);
    if (whole) return ctx[whole[1]] ?? null;
    let missing = false;
    const text = value.replace(PART, (_m, name: string) => {
      const v = ctx[name];
      if (isEmpty(v)) {
        missing = true;
        return "";
      }
      return Array.isArray(v) ? v.join(", ") : String(v);
    });
    return missing && text.trim() === "" ? null : text.replace(/\s+/g, " ").replace(/^,\s*|,\s*$/g, "").trim();
  }
  if (Array.isArray(value)) {
    return value.map((item) => fill(item, ctx)).filter((item) => !isEmpty(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const filled = fill(item, ctx);
      if (!isEmpty(filled)) out[key] = filled;
    }
    return out;
  }
  return value;
}

export function fillTemplate(template: unknown, ctx: TemplateContext): Record<string, unknown> {
  const filled = fill(template, ctx as unknown as Record<string, unknown>);
  return filled && typeof filled === "object" && !Array.isArray(filled) ? (filled as Record<string, unknown>) : {};
}

// Naukri's salary bands (lakhs a year). "At least 5 LPA" asks for every band that can reach 5 or more.
const BANDS: [string, number][] = [["0to3", 3], ["3to6", 6], ["6to10", 10], ["10to15", 15], ["15to25", 25], ["25to50", 50], ["50to75", 75], ["75to100", 100], ["100to500", 500], ["501", Infinity]];
export const salaryBands = (min: number | null | undefined): string[] => (typeof min === "number" && min > 0 ? BANDS.filter(([, top]) => top > min).map(([b]) => b) : []);
