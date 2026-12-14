import { describe, expect, it } from "vitest";
import {
  brisbaneDateOf,
  buildGeoconReport,
  computeFigures,
  defaultPeriod,
  isTestLead,
  sourceLabel,
  stageGroup,
  weekLabel,
  weekNumber,
  type ReportLead,
} from "./geocon-report";

const lead = (over: Partial<ReportLead>): ReportLead => ({
  lead_id: Math.random().toString(36).slice(2),
  email: "buyer@gmail.com",
  state: "ACT",
  ghl_stage: "NO ANSWER",
  created_at: "2026-11-10T01:00:00",
  tags: null,
  ...over,
});

describe("dates", () => {
  it("numbers Saturday–Friday weeks from 31 Oct 2026", () => {
    expect(weekNumber("2026-10-31")).toBe(1);
    expect(weekNumber("2026-11-06")).toBe(1);
    expect(weekNumber("2026-11-07")).toBe(2);
    expect(weekNumber("2026-12-11")).toBe(6);
    expect(weekLabel("2026-12-05", "2026-12-11")).toBe("week 6");
    expect(weekLabel("2026-11-21", "2026-12-04")).toBe("weeks 4 to 5");
  });

  it("defaults to the last complete Sat–Fri week", () => {
    expect(defaultPeriod("2026-12-14")).toEqual({ from: "2026-12-05", to: "2026-12-11" }); // Monday
    expect(defaultPeriod("2026-12-12")).toEqual({ from: "2026-12-05", to: "2026-12-11" }); // Saturday
    expect(defaultPeriod("2026-12-11")).toEqual({ from: "2026-11-28", to: "2026-12-04" }); // Friday: week not over
  });

  it("reads NEXUS's zone-less UTC timestamps as Brisbane dates", () => {
    expect(brisbaneDateOf("2026-12-05T14:32:33.858094")).toBe("2026-12-06");
    expect(brisbaneDateOf("2026-12-05T13:59:00")).toBe("2026-12-05");
    expect(brisbaneDateOf("2026-12-05T01:00:00+10:00")).toBe("2026-12-05");
    expect(brisbaneDateOf(null)).toBeNull();
  });
});

describe("leads", () => {
  it("maps pipeline stages to report groups", () => {
    expect(stageGroup("NO ANSWER").label).toBe("Not yet answered");
    expect(stageGroup("call three").label).toBe("In the call sequence");
    expect(stageGroup("Closed Won").label).toBe("Sold or under contract");
    expect(stageGroup("Virtual Tour Completed").label).toBe("Inspection held");
    expect(stageGroup("Something new").label).toBe("Other");
  });

  it("leaves out test cards", () => {
    expect(isTestLead({ email: "test.geocon@nextkey.com.au" })).toBe(true);
    expect(isTestLead({ email: "jo+test@gmail.com" })).toBe(true);
    expect(isTestLead({ email: "tessa@gmail.com" })).toBe(false);
  });

  it("labels the source from tags", () => {
    expect(sourceLabel({ tags: '["gateway-braddon","source:gateway_website","warm"]' })).toBe("Gateway website");
    expect(sourceLabel({ tags: '["springboard","source:springboard_website_landing"]' })).toBe("Springboard website");
    expect(sourceLabel({ tags: null })).toBe("Direct enquiry");
  });
});

describe("figures", () => {
  const leads = [
    lead({ ghl_stage: "Appointment booked", created_at: "2026-12-06T02:00:00" }), // in period
    lead({ ghl_stage: "Virtual Tour Completed" }),
    lead({ ghl_stage: "Closed Won" }),
    lead({ ghl_stage: "NO ANSWER", state: "nsw" }),
    lead({ ghl_stage: "Call Three", created_at: "2026-12-12T02:00:00" }), // after the period
    lead({ email: "test.geocon@nextkey.com.au" }),
  ];
  const sales = [{ id: "s1", stage: "unconditional", project_name: "The Grande", unit_no: "101", stage_date: "2026-12-07" }];

  it("counts to the end of the period and excludes tests", () => {
    const f = computeFigures({ from: "2026-12-05", to: "2026-12-11", leads, sales });
    expect(f.leadsTotal).toBe(4);
    expect(f.leadsNew).toBe(1);
    expect(f.excludedTests).toBe(1);
    expect(f.appointments).toBe(3); // booked + inspected + sold
    expect(f.inspections).toBe(2); // inspected + sold
    expect(f.sales).toBe(1);
    expect(f.salesInPeriod).toBe(1);
    expect(f.contractsIssued).toBe(1);
    expect(f.states).toEqual([
      { state: "ACT", count: 3 },
      { state: "NSW", count: 1 },
    ]);
  });

  it("does not count a sale made after the period", () => {
    const f = computeFigures({ from: "2026-11-28", to: "2026-12-04", leads, sales });
    expect(f.sales).toBe(0);
  });
});

describe("buildGeoconReport", () => {
  const base = {
    from: "2026-12-05",
    to: "2026-12-11",
    asAt: "2026-12-14",
    leads: [lead({ ghl_stage: "Closed Won" }), lead({})],
    sales: [],
  };

  it("builds subject, Arial HTML and text, with no buyer details", () => {
    const r = buildGeoconReport({ ...base, leads: [lead({ email: "secret.buyer@gmail.com" })] });
    expect(r.subject).toBe("NextKey weekly report to Geocon, week 6 (5 – 11 Dec)");
    expect(r.html).toContain("font-family:Arial");
    expect(r.html).toContain("Monday 14 December");
    expect(r.html).not.toContain("secret.buyer");
    expect(r.text).not.toContain("secret.buyer");
    expect(r.text).toContain("0477 201 245");
  });

  it("escapes typed notes and adds them as bullets", () => {
    const r = buildGeoconReport({ ...base, activity: "- 9 Dec: <b>two</b> inspections\n\n", requests: "Price list" });
    expect(r.html).toContain("&lt;b&gt;two&lt;/b&gt; inspections");
    expect(r.text).toContain("- 9 Dec: <b>two</b> inspections");
    expect(r.html).toContain("From Geocon, please");
  });

  it("warns when the pipeline and the Sales module disagree, and when unsigned", () => {
    const r = buildGeoconReport(base);
    expect(r.warnings.some((w) => /Sales module has 0 exchanged sales/.test(w))).toBe(true);
    expect(r.warnings.some((w) => /No email signature/.test(w))).toBe(true);
  });

  it("appends the sender's signature", () => {
    const r = buildGeoconReport({ ...base, signature: { html: "<p>SIG-HTML</p>", text: "SIG-TEXT" } });
    expect(r.html).toContain("SIG-HTML");
    expect(r.text.endsWith("SIG-TEXT")).toBe(true);
    expect(r.warnings.some((w) => /No email signature/.test(w))).toBe(false);
  });
});
