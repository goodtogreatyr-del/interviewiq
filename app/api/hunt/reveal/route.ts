import { NextResponse } from "next/server";
import { collegeApolloKey, huntContext } from "@/lib/hunt/auth";
import { apollo, type ApolloPerson } from "@/lib/hunt/apollo";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Snap = { id: string; name?: string; title?: string; company?: string };

export async function POST(request: Request) {
  const ctx = await huntContext();
  if (ctx instanceof NextResponse) return ctx;
  const key = await collegeApolloKey(ctx);
  if (key instanceof NextResponse) return key;

  const b = (await request.json().catch(() => ({}))) as { people?: Snap[]; phone?: boolean; email?: boolean };
  const wantPhone = b.phone === true;
  const wantEmail = b.email !== false;
  const snaps = (Array.isArray(b.people) ? b.people : []).filter((p) => p && typeof p.id === "string" && /^[a-f0-9]{24}$/.test(p.id)).slice(0, 10);
  if (!snaps.length) return NextResponse.json({ error: "Pick up to 10 people to reveal." }, { status: 400 });

  // Skip people already revealed (no repeat charge) unless only the phone is still missing.
  const { data: existing } = await ctx.supabase.from("hunt_contacts").select("apollo_person_id, phone_status").eq("college_id", ctx.collegeId).in("apollo_person_id", snaps.map((s) => s.id));
  const have = new Map((existing ?? []).map((e) => [e.apollo_person_id as string, e.phone_status as string]));
  const todo = snaps.filter((s) => !have.has(s.id) || (wantPhone && have.get(s.id) === "none"));
  if (!todo.length) return NextResponse.json({ ok: true, revealed: 0, skipped: snaps.length, requestId: null });

  const query: Record<string, string> = { reveal_personal_emails: "false" };
  if (wantPhone) { query.reveal_phone_number = "true"; query.poll_only = "true"; }
  const res = await apollo<{ matches?: Array<ApolloPerson | null>; request_id_str?: string; phone_enrichment?: { status?: string } }>(
    key, "POST", "/people/bulk_match", { details: todo.map((t) => ({ id: t.id })) }, query
  );
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

  const matches = (res.data.matches ?? []).filter((m): m is ApolloPerson => Boolean(m && m.id));
  const requestId = wantPhone && res.data.phone_enrichment?.status === "pending" ? res.data.request_id_str ?? null : null;
  const snapOf = new Map(todo.map((t) => [t.id, t]));
  const now = new Date().toISOString();

  const rows = matches.map((m) => {
    const sn = snapOf.get(m.id);
    const phone = m.phone_numbers?.[0]?.sanitized_number ?? m.phone_numbers?.[0]?.raw_number ?? null;
    return {
      college_id: ctx.collegeId,
      apollo_person_id: m.id,
      full_name: m.name || [m.first_name, m.last_name].filter(Boolean).join(" ") || sn?.name || null,
      title: m.title || sn?.title || null,
      company: m.organization?.name || sn?.company || null,
      company_domain: m.organization?.primary_domain || null,
      company_size: m.organization?.estimated_num_employees ? String(m.organization.estimated_num_employees) : null,
      city: m.city || null,
      country: m.country || null,
      linkedin_url: m.linkedin_url || null,
      email: wantEmail && m.email && !/not_unlocked|email_not/i.test(m.email) ? m.email : null,
      email_status: m.email_status || null,
      phone,
      phone_status: phone ? "found" : requestId ? "pending" : "none",
      phone_request_id: requestId,
      revealed_by: ctx.userId,
      updated_at: now,
    };
  });
  if (rows.length) {
    const { error } = await ctx.supabase.from("hunt_contacts").upsert(rows, { onConflict: "college_id,apollo_person_id" });
    if (error) return NextResponse.json({ error: "Revealed, but could not save the contacts." }, { status: 500 });
  }
  return NextResponse.json({
    ok: true,
    revealed: rows.length,
    withEmail: rows.filter((r) => r.email).length,
    requestId,
    contacts: rows.map((r) => ({ id: r.apollo_person_id, email: r.email, phone: r.phone, phoneStatus: r.phone_status })),
  });
}
