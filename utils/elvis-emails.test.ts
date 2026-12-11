import { describe, it, expect } from "vitest";
import { agentFromTags, agentLabel, belongsToOpportunity, deliveryFor, previewDocument, type ElvisEmail } from "./elvis-emails";
import type { EmailMessage } from "./email-events";
import { elvisEmailLogRow } from "./email-log";

const email: ElvisEmail = {
  id: "e1",
  subject: "Elvis found 3 properties for you, Michael — NextKey",
  toEmail: "harris.michael.83@gmail.com",
  fromName: "NextKey Property Strategists",
  fromEmail: "glenn.m@nextkey.com.au",
  sentAt: "2026-12-04T12:16:10Z",
  agent: "property-match",
};

const msg = (over: Partial<EmailMessage>): EmailMessage => ({
  subject: email.subject,
  sentAt: "2026-12-04T12:16:11Z",
  deliveredAt: "2026-12-04T12:16:12Z",
  openedAt: "2026-12-04T21:03:10Z",
  status: "opened",
  problem: null,
  ...over,
});

describe("agentFromTags / agentLabel", () => {
  it("takes the tag after 'elvis' and names it in plain English", () => {
    expect(agentFromTags(["elvis", "property-match"])).toBe("property-match");
    expect(agentLabel("property-match")).toBe("Property matches");
  });
  it("copes with missing or odd tags", () => {
    expect(agentFromTags(null)).toBeNull();
    expect(agentFromTags(["elvis"])).toBeNull();
    expect(agentLabel(null)).toBe("Automated email");
    expect(agentLabel("meeting-invite")).toBe("meeting invite");
  });
});

describe("deliveryFor", () => {
  it("matches Brevo's record by subject within ten minutes", () => {
    expect(deliveryFor(email, [msg({})])?.status).toBe("opened");
  });
  it("picks the closest send when the same subject went out more than once", () => {
    const near = msg({ sentAt: "2026-12-04T12:17:00Z", status: "delivered" });
    const far = msg({ sentAt: "2026-12-04T12:24:00Z", status: "opened" });
    expect(deliveryFor(email, [far, near])?.status).toBe("delivered");
  });
  it("does not match a different subject or a send hours apart", () => {
    expect(deliveryFor(email, [msg({ subject: "Something else" })])).toBeNull();
    expect(deliveryFor(email, [msg({ sentAt: "2026-12-04T15:00:00Z" })])).toBeNull();
    expect(deliveryFor({ ...email, sentAt: null }, [msg({})])).toBeNull();
  });
});

describe("belongsToOpportunity", () => {
  it("allows rows linked to the opportunity or sent to the lead", () => {
    expect(belongsToOpportunity({ opportunity_id: "o1", to_email: "x@y.z" }, "o1", null)).toBe(true);
    expect(belongsToOpportunity({ opportunity_id: null, to_email: "Lead@Y.z" }, "o1", " lead@y.z")).toBe(true);
  });
  it("refuses anything else", () => {
    expect(belongsToOpportunity({ opportunity_id: "o2", to_email: "x@y.z" }, "o1", "lead@y.z")).toBe(false);
    expect(belongsToOpportunity({ opportunity_id: null, to_email: "x@y.z" }, "o1", null)).toBe(false);
    expect(belongsToOpportunity({ opportunity_id: null, to_email: "" }, "o1", "")).toBe(false);
  });
});

describe("previewDocument", () => {
  it("makes links open in a new tab, not inside the preview", () => {
    expect(previewDocument("<p>x</p>")).toContain('<base target="_blank">');
  });
});

describe("elvisEmailLogRow", () => {
  const input = {
    to: " Lead@Example.com ",
    subject: "Hi",
    html: "<p>Hi</p>",
    fromEmail: "glenn.m@nextkey.com.au",
    fromName: "Glenn",
    messageId: "<a@b>",
    agent: "meeting-invite",
  };
  it("is an unowned outbound Elvis row with the Message-ID kept for threading", () => {
    expect(elvisEmailLogRow(input)).toMatchObject({
      sent_by: "elvis",
      owner_user_email: null,
      to_email: "lead@example.com",
      message_id: "<a@b>",
      tags: ["elvis", "meeting-invite"],
    });
  });
  it("stores the body with private-link tokens removed", () => {
    const tok = "Zp4Qm8Rk2Ls9Tn3Vw7Xy1Bc5dE6fG7hI8jK9lM0nO";
    const row = elvisEmailLogRow({ ...input, html: `<a href="https://crm.nextkey.com.au/sign/${tok}">Sign</a>` });
    expect(row.body_html).not.toContain(tok);
  });
  it("stores no Message-ID when Brevo returned none", () => {
    expect(elvisEmailLogRow({ ...input, messageId: "" }).message_id).toBeNull();
  });
});
