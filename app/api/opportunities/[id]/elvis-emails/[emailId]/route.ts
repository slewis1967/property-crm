import { NextResponse } from "next/server";
import { requireAuth } from "@/utils/cf-access";
import { supabase } from "@/utils/supabase";
import { sanitizeEmailHtml } from "@/utils/sanitize-email";
import { ELVIS_SENT_BY } from "@/utils/email-log";

/**
 * The body of one email Elvis sent, for the "Emails from Elvis" section on the
 * opportunity page (opened on click, so the page doesn't load every body).
 *
 * /api/emails/[id] can't serve these: it only returns mail in the caller's own
 * mailboxes, and Elvis's copies belong to no one's mailbox (owner_user_email is
 * null so they don't fill anyone's inbox). Only sent_by = 'elvis' rows are
 * served here, so this can't be used to read a colleague's personal mail.
 * Marketing users never reach it: the proxy role gate only lets them into the
 * marketing allowlist.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string; emailId: string }> },
) {
  const auth = await requireAuth(req);
  if (auth instanceof NextResponse) return auth;
  const { emailId } = await params;

  const { data, error } = await supabase
    .from("email_log")
    .select("id,subject,to_email,from_name,from_email,sent_at,body_html")
    .eq("id", emailId)
    .eq("sent_by", ELVIS_SENT_BY)
    .maybeSingle();
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ ok: false, error: "Email not found" }, { status: 404 });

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
