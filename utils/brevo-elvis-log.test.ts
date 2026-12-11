import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

/**
 * Every automated send keeps a copy in email_log as an email from Elvis, so the
 * opportunity page can show what was actually said. These pin the rules:
 * stored by default, one row per recipient, skipped when the caller logs its
 * own row, linked when asked, and a failed insert never fails the send.
 */
const insert = vi.fn();
vi.mock("./supabase", () => ({
  supabase: { from: vi.fn(() => ({ insert })) },
}));

import { sendBrevoEmail } from "./brevo";

describe("sendBrevoEmail — stored copy of Elvis's emails", () => {
  const savedKey = process.env.BREVO_API_KEY;
  const realFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.BREVO_API_KEY = "test-key";
    insert.mockReset();
    insert.mockResolvedValue({ error: null });
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ messageId: "<m1@smtp-relay.mailin.fr>" }), {
        status: 201,
        headers: { "content-type": "application/json" },
      }),
    ) as unknown as typeof fetch;
  });

  afterEach(() => {
    if (savedKey === undefined) delete process.env.BREVO_API_KEY;
    else process.env.BREVO_API_KEY = savedKey;
    globalThis.fetch = realFetch;
  });

  const base = {
    to: [{ email: "Lead@Example.com", name: "A Lead" }, { email: "co@example.com" }],
    subject: "Your meeting is booked",
    html: "<p>See you then</p>",
    tags: ["meeting-invite"],
    fromEmail: "glenn.m@nextkey.com.au",
    fromName: "Glenn Mayes",
  };

  it("stores one Elvis row per recipient by default, agent from the first tag", async () => {
    const res = await sendBrevoEmail(base);
    expect(res.ok).toBe(true);
    expect(insert).toHaveBeenCalledTimes(1);
    const rows = insert.mock.calls[0][0] as Record<string, unknown>[];
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      direction: "outbound",
      sent_by: "elvis",
      to_email: "lead@example.com",
      to_name: "A Lead",
      from_email: "glenn.m@nextkey.com.au",
      subject: "Your meeting is booked",
      body_html: "<p>See you then</p>",
      message_id: "<m1@smtp-relay.mailin.fr>",
      owner_user_email: null,
      tags: ["elvis", "meeting-invite"],
    });
  });

  it("does not store a copy when the caller logs its own row", async () => {
    await sendBrevoEmail({ ...base, elvisLog: false });
    expect(insert).not.toHaveBeenCalled();
  });

  it("links the copy to an opportunity and contact when given", async () => {
    await sendBrevoEmail({
      ...base,
      to: [base.to[0]],
      elvisLog: { agent: "signing-request", opportunityId: "opp-9", contactId: "c-1" },
    });
    const [row] = insert.mock.calls[0][0] as Record<string, unknown>[];
    expect(row).toMatchObject({ opportunity_id: "opp-9", contact_id: "c-1", tags: ["elvis", "signing-request"] });
  });

  it("still reports the send as ok when storing the copy fails", async () => {
    insert.mockRejectedValue(new Error("db down"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await sendBrevoEmail(base);
    expect(res.ok).toBe(true);
  });

  it("stores nothing when the send itself fails", async () => {
    globalThis.fetch = vi.fn(async () => new Response("no", { status: 400 })) as unknown as typeof fetch;
    const res = await sendBrevoEmail(base);
    expect(res.ok).toBe(false);
    expect(insert).not.toHaveBeenCalled();
  });
});
