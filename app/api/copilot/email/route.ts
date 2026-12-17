import { NextResponse } from "next/server";
import { Buffer } from "node:buffer";
import { getCopilotContext } from "@/lib/copilot/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const auth = await getCopilotContext();
  if (!auth.ok) return auth.response;
  const { context } = auth;

  const verifiedEmail = context.user.email;
  if (!verifiedEmail || !context.user.email_confirmed_at) {
    return NextResponse.json({ error: "Confirm your sign-in email before sending reports." }, { status: 403 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    return NextResponse.json({ error: "Email delivery is not configured yet. Add RESEND_API_KEY and RESEND_FROM_EMAIL on the server after verifying the sender domain." }, { status: 503 });
  }

  let body: { confirmed?: boolean; workbookBase64?: string; filename?: string };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid email request." }, { status: 400 }); }

  if (body.confirmed !== true) {
    return NextResponse.json({ error: "Please confirm sending the workbook to your verified email address." }, { status: 400 });
  }
  if (typeof body.workbookBase64 !== "string" || body.workbookBase64.length < 40 || body.workbookBase64.length > 8_000_000) {
    return NextResponse.json({ error: "The workbook attachment is missing or exceeds the 5 MB limit." }, { status: 400 });
  }

  const allowedFilename = context.role === "student"
    ? "INTERVIEWIQ-my-interview-report.xlsx"
    : "INTERVIEWIQ-placement-analysis.xlsx";
  if (body.filename !== allowedFilename) {
    return NextResponse.json({ error: "The workbook filename does not match your account type." }, { status: 400 });
  }

  const workbook = Buffer.from(body.workbookBase64, "base64");
  if (workbook.length < 100 || workbook.length > 5 * 1024 * 1024 || workbook.subarray(0, 4).toString("hex") !== "504b0304") {
    return NextResponse.json({ error: "The attachment is not a valid supported Excel workbook or exceeds the 5 MB limit." }, { status: 400 });
  }

  const { data: audit, error: auditError } = await context.supabase
    .from("copilot_email_deliveries")
    .insert({
      college_id: context.collegeId,
      user_id: context.user.id,
      recipient_email: verifiedEmail,
      attachment_name: allowedFilename,
      status: "requested",
    })
    .select("id")
    .single();

  if (auditError || !audit) {
    console.error("Copilot email audit insert failed:", auditError);
    return NextResponse.json({ error: "The email request could not be recorded. Nothing was sent." }, { status: 500 });
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `interviewiq-copilot-report-${audit.id}`,
      },
      body: JSON.stringify({
        from,
        to: [verifiedEmail],
        subject: context.role === "student" ? "Your INTERVIEWIQ interview report" : "Your INTERVIEWIQ placement analysis",
        html: `<p>Your requested INTERVIEWIQ report is attached.</p><p>This workbook contains only records your signed-in account was authorized to access. Scores are practice indicators, not hiring decisions.</p><p>Generated at ${new Date().toISOString()}.</p>`,
        attachments: [{
          filename: allowedFilename,
          content: workbook.toString("base64"),
          content_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }],
      }),
      cache: "no-store",
    });

    const result = await response.json() as { id?: string; message?: string };
    if (!response.ok || !result.id) {
      await context.supabase.from("copilot_email_deliveries").update({ status: "failed" }).eq("id", audit.id);
      console.error("Resend rejected Copilot report email:", response.status, result);
      return NextResponse.json({ error: "The email provider did not accept the report. No successful delivery was recorded." }, { status: 502 });
    }

    const { error: auditUpdateError } = await context.supabase.from("copilot_email_deliveries")
      .update({ status: "sent", provider_message_id: result.id, sent_at: new Date().toISOString() })
      .eq("id", audit.id);
    if (auditUpdateError) console.error("Email accepted but audit status update failed:", auditUpdateError);

    return NextResponse.json({
      success: true,
      recipient: verifiedEmail,
      providerMessageId: result.id,
      note: "The email provider accepted the message. Inbox delivery can still depend on recipient mail-server filtering.",
    });
  } catch (error) {
    await context.supabase.from("copilot_email_deliveries").update({ status: "failed" }).eq("id", audit.id);
    console.error("Copilot report email request failed:", error);
    return NextResponse.json({ error: "The report email could not be submitted." }, { status: 502 });
  }
}
