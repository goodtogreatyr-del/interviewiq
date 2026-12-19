import { NextResponse } from "next/server";
import { collegeApolloKey, huntContext } from "@/lib/hunt/auth";
import { apollo } from "@/lib/hunt/apollo";

export const dynamic = "force-dynamic";

type Bucket = { limit?: number; consumed?: number; left_over?: number };

export async function GET() {
  const ctx = await huntContext();
  if (ctx instanceof NextResponse) return ctx;
  const key = await collegeApolloKey(ctx);
  if (key instanceof NextResponse) return key;
  const res = await apollo<Record<string, unknown>>(key, "POST", "/usage_stats/credit_usage_stats", {});
  if (!res.ok) return NextResponse.json({ available: false, reason: res.error });
  const root = ((res.data.credit_usage_stats as Record<string, Bucket> | undefined) ?? (res.data as Record<string, Bucket>));
  const pick = (name: string) => {
    const b = root?.[name];
    return b && typeof b === "object" ? { limit: b.limit ?? 0, used: b.consumed ?? 0, left: b.left_over ?? 0 } : null;
  };
  return NextResponse.json({ available: true, email: pick("lead_credit"), phone: pick("direct_dial_credit") });
}
