import { NextResponse } from "next/server";
import { collegeApolloKey, huntContext } from "@/lib/hunt/auth";
import { apollo } from "@/lib/hunt/apollo";

export const dynamic = "force-dynamic";

// Walks the poll result and collects { personId -> first phone number }.
function collectPhones(node: unknown, out: Map<string, string>) {
  if (Array.isArray(node)) { node.forEach((n) => collectPhones(n, out)); return; }
  if (!node || typeof node !== "object") return;
  const o = node as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id : typeof o.person_id === "string" ? o.person_id : null;
  if (id) {
    const nums = Array.isArray(o.phone_numbers) ? (o.phone_numbers as Array<Record<string, unknown>>) : [];
    const first = nums.map((n) => (n.sanitized_number ?? n.raw_number ?? n.number) as string | undefined).find(Boolean);
    const single = typeof o.phone_number === "string" ? o.phone_number : typeof o.sanitized_phone === "string" ? o.sanitized_phone : undefined;
    const p = first ?? single;
    if (p) out.set(id, p);
  }
  Object.values(o).forEach((v) => collectPhones(v, out));
}

export async function POST(request: Request) {
  const ctx = await huntContext();
  if (ctx instanceof NextResponse) return ctx;
  const key = await collegeApolloKey(ctx);
  if (key instanceof NextResponse) return key;
  const { requestId } = (await request.json().catch(() => ({}))) as { requestId?: string };
  if (!requestId || !/^-?[0-9]+$/.test(requestId)) return NextResponse.json({ error: "Bad request id." }, { status: 400 });

  const res = await apollo<Record<string, unknown>>(key, "GET", `/webhook_result/${requestId}`);
  if (!res.ok) {
    if (res.status === 404 && /PENDING/i.test(JSON.stringify(res.data))) return NextResponse.json({ pending: true });
    if (res.status === 410) {
      await ctx.supabase.from("hunt_contacts").update({ phone_status: "not_found" }).eq("college_id", ctx.collegeId).eq("phone_request_id", requestId).eq("phone_status", "pending");
      return NextResponse.json({ pending: false, expired: true, contacts: [] });
    }
    return NextResponse.json({ error: res.error }, { status: 400 });
  }

  const phones = new Map<string, string>();
  collectPhones(res.data, phones);
  const { data: pend } = await ctx.supabase.from("hunt_contacts").select("apollo_person_id").eq("college_id", ctx.collegeId).eq("phone_request_id", requestId).eq("phone_status", "pending");
  const now = new Date().toISOString();
  const contacts: Array<{ id: string; phone: string | null }> = [];
  for (const row of pend ?? []) {
    const id = row.apollo_person_id as string;
    const phone = phones.get(id) ?? null;
    await ctx.supabase.from("hunt_contacts").update({ phone, phone_status: phone ? "found" : "not_found", updated_at: now }).eq("college_id", ctx.collegeId).eq("apollo_person_id", id);
    contacts.push({ id, phone });
  }
  return NextResponse.json({ pending: false, contacts });
}
