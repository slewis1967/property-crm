import { NextResponse } from "next/server";
import { requireAuth } from "@/utils/cf-access";
import { supabase } from "@/utils/supabase";
import { sanitizeEmailHtml } from "@/utils/sanitize-email";
import { ELVIS_SENT_BY } from "@/utils/email-log";
import { belongsToOpportunity } from "@/utils/elvis-emails";
import { nexusApi } from "@/utils/nexus-api";

/**
 * The body of one email Elvis sent, for the "Emails from Elvis" section on the
 * opportunity page (opened on click, so the page doesn't load every body).
 *
 * /api/emails/[id] can't serve these: it only returns mail in the caller's own
 * mailboxes, and Elvis's copies belong to no one's mailbox (owner_user_email is
 * null so they don't fill anyone's inbox). Only sent_by = 'elvis' rows are
 * served here, so this can't be used to read a colleague's personal mail, and
 * only when the email belongs to the opportunity in the path (linked to it, or
 * sent to the lead's address). Stored bodies already have private-link tokens
 * removed (utils/redact-links.ts).
 * Marketing users never reach it: the proxy role gate only lets them into the
 * marketing allowlist.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string; emailId: string }> },
) {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const { id, emailId } = await params;

  const { data, error } = await supabase
    .from("email_log")
    .select("id,subject,to_email,from_name,from_email,sent_at,body_html,opportunity_id")
    .eq("id", emailId)
    .eq("sent_by", ELVIS_SENT_BY)
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, error: "Email not found" }, { status: 404 });

  // Linked rows pass without a lookup; otherwise compare with the lead's address.
  let leadEmail: string | null = null;
  if (data.opportunity_id !== id) {
    try {
      const res = await nexusApi(`/api/leads/${encodeURIComponent(id)}`, { cache: "no-store" });
      if (res.ok) leadEmail = ((await res.json()) as { email?: string | null }).email ?? null;
    } catch {
      /* treated as no match below */
    }
  }
  // Same 404 as a missing id, so this can't be used to probe which ids exist.
  if (!belongsToOpportunity(data, id, leadEmail)) {
    return NextResponse.json({ ok: false, error: "Email not found" }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    email: {
      id: data.id,
      subject: data.subject,
      to: data.to_email,
      fromName: data.from_name,
      fromEmail: data.from_email,
      sentAt: data.sent_at,
      html: sanitizeEmailHtml(data.body_html),
    },
  });
}
