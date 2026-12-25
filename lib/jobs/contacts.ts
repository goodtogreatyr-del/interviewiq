// Contact details a recruiter wrote in a hiring post ("share your CV at hr@acme.in", "call 98100 00000").
// Read from the post text when the card is shown, so older posts get them too.
const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const PHONE = /(?:\+?91[\s-]?|0)?[6-9]\d{2}[\s-]?\d{3}[\s-]?\d{4}\b|(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}\b/g;

export function emailsIn(text: string | null | undefined): string[] {
  const out = (text ?? "").match(EMAIL) ?? [];
  return [...new Set(out.map((e) => e.toLowerCase().replace(/\.+$/, "")))]
    .filter((e) => !/(linkedin|example|domain|yourmail|email)\.(com|in)$/.test(e) && !/\.(png|jpe?g|gif|webp)$/.test(e))
    .slice(0, 3);
}

export function phonesIn(text: string | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of (text ?? "").match(PHONE) ?? []) {
    const digits = raw.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10 || seen.has(digits) || /^(\d)\1{9}$/.test(digits)) continue;
    seen.add(digits);
    out.push(`+91 ${digits.slice(0, 5)} ${digits.slice(5)}`);
  }
  return out.slice(0, 3);
}

// Experience a post asks for. "Freshers can apply" counts as 0 years; "no freshers" does not.
export function postExperience(text: string | null | undefined): { min: number | null; max: number | null } {
  const t = (text ?? "").toLowerCase();
  const range = t.match(/(\d{1,2})\s*(?:-|–|to)\s*(\d{1,2})\s*(?:\+\s*)?(?:years|yrs|yr|year)/);
  if (range) return { min: Number(range[1]), max: Number(range[2]) };
  const plus = t.match(/(\d{1,2})\s*\+\s*(?:years|yrs|yr|year)|(?:minimum|min\.?|at least)\s*(\d{1,2})\s*(?:years|yrs|yr|year)/);
  if (plus) return { min: Number(plus[1] ?? plus[2]), max: null };
  if (/\bfreshers?\b|entry[ -]level|0\s*-\s*1\s*(?:years|yrs|yr)|no experience (?:needed|required)/.test(t) && !/no freshers|freshers? (?:are )?not|not for freshers/.test(t)) return { min: 0, max: 1 };
  return { min: null, max: null };
}
