import { describe, it, expect } from "vitest";
import { redactBearerLinks, redactUrl } from "./redact-links";

describe("redactUrl", () => {
  it("removes the token from each private-link route", () => {
    const tok = "q7Xk2mP9vL4sT8nR3wY6zB1c";
    for (const route of ["sign", "portal", "shortlist", "join", "files"]) {
      expect(redactUrl(`https://crm.nextkey.com.au/${route}/${tok}`)).toBe(
        `https://crm.nextkey.com.au/${route}/REDACTED`,
      );
    }
    expect(redactUrl(`https://crm.nextkey.com.au/api/introducer/onboarding/${tok}/nda`)).toBe(
      "https://crm.nextkey.com.au/api/introducer/onboarding/REDACTED/nda",
    );
  });

  it("removes secret query values, keeping the rest of the link", () => {
    expect(
      redactUrl("https://x.supabase.co/storage/v1/object/sign/docs/a.pdf?token=eyJhbGciOi.abc&download=1"),
    ).toBe("https://x.supabase.co/storage/v1/object/sign/docs/a.pdf?token=REDACTED&download=1");
    expect(redactUrl("https://e.example/u?id=7&amp;sig=abc")).toBe("https://e.example/u?id=7&amp;sig=REDACTED");
    expect(redactUrl("https://e.example/u?ref=a9F3kL0pQ7rT2vX8yZ1bC4")).toBe("https://e.example/u?ref=REDACTED");
  });

  it("leaves ordinary links alone", () => {
    for (const u of [
      "https://nextkey.com.au/book-a-call",
      "https://springboardhomes.com.au/eligibility?utm_source=email",
      "https://book.springboardhomes.com.au/glenn",
      "https://www.realestate.com.au/property-house-vic-cranbourne+east-12345",
    ]) {
      expect(redactUrl(u)).toBe(u);
    }
  });
});

describe("redactBearerLinks", () => {
  it("redacts both the href and the visible text of a signing link", () => {
    const tok = "Zp4Qm8Rk2Ls9Tn3Vw7Xy1Bc5";
    const html = `<a href="https://crm.nextkey.com.au/sign/${tok}">https://crm.nextkey.com.au/sign/${tok}</a>`;
    const out = redactBearerLinks(html);
    expect(out).not.toContain(tok);
    expect(out).toBe(
      '<a href="https://crm.nextkey.com.au/sign/REDACTED">https://crm.nextkey.com.au/sign/REDACTED</a>',
    );
  });
  it("is a no-op on empty input", () => {
    expect(redactBearerLinks("")).toBe("");
  });
});

describe("token shapes", () => {
  it("catches real CRM token shapes, including ones cut up by - and _", () => {
    for (const tok of [
      "kX3_9aB-2cD4eF6gH8iJ0kL1mN3oP5qR7sT9uV1wX3y", // 43-char base64url with separators
      "eyJjaWQiOiIxMjMifQ.Zk2p9QmX7rLs4Tn8Vw3Yb6Cd1Ef5Gh0Ij", // payload.signature
      "3f2b8c1e-9a4d-4e7f-b6c2-1d8e9f0a2b3c", // uuid
    ]) {
      expect(redactUrl(`https://crm.nextkey.com.au/sign/${tok}`)).toBe("https://crm.nextkey.com.au/sign/REDACTED");
    }
  });
});
