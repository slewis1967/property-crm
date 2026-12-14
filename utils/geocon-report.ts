/**
 * The weekly report NextKey sends Geocon under the Springboard Partnership
 * Agreement, clause 4.2(4): leads, appointments, inspections, contracts and
 * sales for a period, built as an email body that staff copy and paste.
 *
 * Pure functions only. The War Room route (/api/war-room/geocon-report) loads
 * the data: leads from the NEXUS "Geocon ACT" pipeline, sale records from
 * partner_enquiries (the /sales module).
 *
 * The series runs in Saturday–Friday weeks. Week 1 began Saturday 31 October
 * 2026, when the campaign started.
 *
 * Buyer details never go in this report: Geocon gets names only once a buyer
 * is registered under clause 7.
 */
import { EMAIL_FONT, type SignatureBlock } from "./email-signature";

export const GEOCON_PIPELINE_ID = "29db1ea0-95f4-46aa-ae83-f671d7a76ce4";
export const GEOCON_REPORT_TO = "Jack Ison <jack.ison@geocon.com.au>";
export const GEOCON_REPORT_CC = "Glenn Mayes <glenn.m@nextkey.com.au>";
export const GEOCON_CONTACT_LINE = "Glenn Mayes, NextKey · 0477 201 245 · glenn.m@nextkey.com.au";
export const GEOCON_SALES_TARGET = "8 Sales by 24 December 2026";
/** Saturday 31 October 2026, the first day of Week 1. */
export const SERIES_START = "2026-10-31";

export type ReportLead = {
  lead_id: string;
  email: string | null;
  state: string | null;
  ghl_stage: string | null;
  created_at: string | null;
  tags: string | null;
};

export type ReportSale = {
  id: string;
  stage: string;
  project_name: string | null;
  unit_no: string | null;
  /** Brisbane date (YYYY-MM-DD) the deal reached its current stage. */
  stage_date: string | null;
};

export type ReportInput = {
  from: string; // YYYY-MM-DD, Brisbane, inclusive
  to: string; // YYYY-MM-DD, Brisbane, inclusive
  asAt: string; // YYYY-MM-DD, Brisbane
  leads: ReportLead[];
  sales: ReportSale[];
  /** Free-text lines typed in the panel; one bullet per line. */
  activity?: string;
  requests?: string;
  signature?: SignatureBlock | null;
};

export type ReportOutput = {
  subject: string;
  html: string;
  text: string;
  /** Staff-only notes about the numbers. Never part of the email. */
  warnings: string[];
  figures: ReportFigures;
};

export type ReportFigures = {
  leadsTotal: number;
  leadsNew: number;
  appointments: number;
  inspections: number;
  contractsIssued: number;
  contractsIssuedInPeriod: number;
  sales: number;
  salesInPeriod: number;
  stageGroups: { label: string; meaning: string; count: number }[];
  states: { state: string; count: number }[];
  sources: { label: string; count: number }[];
  excludedTests: number;
};

// ── Dates ────────────────────────────────────────────────────────────────────

const DAY_MS = 86_400_000;

function utcDay(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

function ymdOf(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function isYmd(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(utcDay(s)) && ymdOf(utcDay(s)) === s;
}

/** Report week number for a date (Week 1 = 31 Oct – 6 Nov 2026). */
export function weekNumber(ymd: string): number {
  return Math.floor((utcDay(ymd) - utcDay(SERIES_START)) / (7 * DAY_MS)) + 1;
}

/**
 * The default period: the last complete Saturday–Friday week before `today`.
 * On a Saturday that is the week that ended yesterday.
 */
export function defaultPeriod(today: string): { from: string; to: string } {
  const t = utcDay(today);
  const dow = new Date(t).getUTCDay(); // 0 Sun … 5 Fri, 6 Sat
  const daysSinceFriday = ((dow - 5 + 7) % 7) || 7;
  const to = t - daysSinceFriday * DAY_MS;
  return { from: ymdOf(to - 6 * DAY_MS), to: ymdOf(to) };
}

/**
 * NEXUS stamps created_at with the Fly machine's clock (UTC) and no zone,
 * e.g. "2026-12-05T14:32:33.858". Read it as UTC and give the Brisbane date.
 */
export function brisbaneDateOf(ts: string | null): string | null {
  if (!ts) return null;
  const hasZone = /[zZ]|[+-]\d{2}:?\d{2}$/.test(ts);
  const ms = Date.parse(hasZone ? ts : `${ts.replace(" ", "T")}Z`);
  if (Number.isNaN(ms)) return null;
  return ymdOf(ms + 10 * 3_600_000); // Brisbane is UTC+10 all year
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function longDate(ymd: string, withDay = false): string {
  const d = new Date(utcDay(ymd));
  const s = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return withDay ? `${DAYS[d.getUTCDay()]} ${s}` : s;
}

function rangeText(from: string, to: string): string {
  const year = to.slice(0, 4);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))} – ${longDate(to)} ${year}`;
  return `${longDate(from)} – ${longDate(to)} ${year}`;
}

function shortRange(from: string, to: string): string {
  const f = new Date(utcDay(from));
  const t = new Date(utcDay(to));
  const fm = MONTHS[f.getUTCMonth()].slice(0, 3);
  const tm = MONTHS[t.getUTCMonth()].slice(0, 3);
  return fm === tm ? `${f.getUTCDate()} – ${t.getUTCDate()} ${tm}` : `${f.getUTCDate()} ${fm} – ${t.getUTCDate()} ${tm}`;
}

export function weekLabel(from: string, to: string): string {
  const a = weekNumber(from);
  const b = weekNumber(to);
  if (a < 1 || b < 1) return "";
  return a === b ? `week ${a}` : `weeks ${a} to ${b}`;
}

// ── Stages ───────────────────────────────────────────────────────────────────

type Group = { key: string; label: string; meaning: string; stages: string[] };

/**
 * How the Geocon ACT pipeline's stages are told to Geocon. The order is the
 * order of the table. Stage names match NEXUS case-insensitively.
 */
export const STAGE_GROUPS: Group[] = [
  {
    key: "sold",
    label: "Sold or under contract",
    meaning: "Deposit paid, contract signed or exchanged.",
    stages: ["Deposit Paid", "Contract Executed", "Contract Unconditional/Exchanged", "Closed Won"],
  },
  {
    key: "contract",
    label: "Proposal, EOI or contract out",
    meaning: "Proposal made, EOI processed or contract sent for signing.",
    stages: ["Proposal Sent", "Negotiating", "EOI processed", "Contract sent for signing"],
  },
  {
    key: "finance",
    label: "Finance in progress",
    meaning: "Buyer's finance details collected or with the broker.",
    stages: [
      "fact find in play", "fact find completed", "Factfind sent to broker", "Request for more information",
      "Information recieved", "YLA presentation recieved", "Presentation meeting booked",
      "Instructions to setup directors ID Sent", "Directors ID recieved", "Directors ID sent to YLA",
    ],
  },
  {
    key: "inspected",
    label: "Inspection held",
    meaning: "Buyer has toured the apartments (virtual).",
    stages: ["Virtual Tour Completed"],
  },
  {
    key: "appointment",
    label: "Appointment booked",
    meaning: "Meeting with NextKey booked.",
    stages: ["Appointment booked"],
  },
  {
    key: "screening",
    label: "Contacted, being screened",
    meaning: "Spoken to or asked us to make contact (clause 4.2(2)).",
    stages: ["Qualified", "Matched", "Contacted", "Contact Request Txt"],
  },
  {
    key: "calling",
    label: "In the call sequence",
    meaning: "New, or calls 1 to 3 under way.",
    stages: ["New Lead", "New Enquiry", "CALL 1", "CALL TWO", "Call Three"],
  },
  {
    key: "noanswer",
    label: "Not yet answered",
    meaning: "Calls made, no answer yet; still being followed up.",
    stages: ["NO ANSWER"],
  },
  { key: "nurture", label: "Nurture", meaning: "Not ready yet; staying in touch.", stages: ["NURTURE"] },
  {
    key: "closed",
    label: "No further follow-up",
    meaning: "Buyer not proceeding or asked not to be contacted.",
    stages: ["No Follow up required", "Closed Lost"],
  },
];

const OTHER_GROUP: Group = { key: "other", label: "Other", meaning: "Stage not yet mapped for this report.", stages: [] };

export function stageGroup(stage: string | null): Group {
  const s = (stage ?? "").trim().toLowerCase();
  if (!s) return STAGE_GROUPS.find((g) => g.key === "calling")!;
  return STAGE_GROUPS.find((g) => g.stages.some((x) => x.toLowerCase() === s)) ?? OTHER_GROUP;
}

/** Group keys at or past each milestone, as at the report date. */
const AT_OR_PAST_APPOINTMENT = new Set(["appointment", "inspected", "finance", "contract", "sold"]);
const AT_OR_PAST_INSPECTION = new Set(["inspected", "finance", "contract", "sold"]);

/** Sale-record stages (utils/partner.ts DealStage). */
const CONTRACT_STAGES = new Set(["contract_issued", "unconditional", "settled"]);
const SOLD_STAGES = new Set(["unconditional", "settled"]);

// ── Leads ────────────────────────────────────────────────────────────────────

/** Internal test cards (e.g. test.geocon@nextkey.com.au) are left out. */
export function isTestLead(l: Pick<ReportLead, "email">): boolean {
  const e = (l.email ?? "").toLowerCase();
  return /^test[.+_-]/.test(e) || /\+test@/.test(e) || /@(example|test)\./.test(e);
}

function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

const SOURCE_LABELS: Record<string, string> = {
  gateway_website: "Gateway website",
  grande_website: "The Grande website",
  springboard_website_landing: "Springboard website",
  springboard_website_eligibility: "Springboard website",
};

export function sourceLabel(l: Pick<ReportLead, "tags">): string {
  const tag = parseTags(l.tags).find((t) => t.startsWith("source:"));
  const key = tag?.slice("source:".length) ?? "";
  if (SOURCE_LABELS[key]) return SOURCE_LABELS[key];
  if (/gateway/i.test(key)) return "Gateway website";
  if (/grande/i.test(key)) return "The Grande website";
  if (/springboard/i.test(key)) return "Springboard website";
  return "Direct enquiry";
}

function countBy<T>(items: T[], key: (t: T) => string): { key: string; count: number }[] {
  const m = new Map<string, number>();
  for (const it of items) m.set(key(it), (m.get(key(it)) ?? 0) + 1);
  return [...m.entries()].map(([k, count]) => ({ key: k, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

// ── Figures ──────────────────────────────────────────────────────────────────

export function computeFigures(input: Pick<ReportInput, "from" | "to" | "leads" | "sales">): ReportFigures {
  const { from, to } = input;
  const real = input.leads.filter((l) => !isTestLead(l));
  const upTo = real.filter((l) => {
    const d = brisbaneDateOf(l.created_at);
    return !d || d <= to;
  });
  const inPeriod = (d: string | null) => !!d && d >= from && d <= to;

  const groups = upTo.map((l) => stageGroup(l.ghl_stage));
  const stageGroups = [...STAGE_GROUPS, OTHER_GROUP]
    .map((g) => ({ label: g.label, meaning: g.meaning, count: groups.filter((x) => x.key === g.key).length }))
    .filter((g) => g.count > 0);

  const sales = input.sales.filter((s) => !s.stage_date || s.stage_date <= to);
  const contracts = sales.filter((s) => CONTRACT_STAGES.has(s.stage));
  const sold = sales.filter((s) => SOLD_STAGES.has(s.stage));

  return {
    leadsTotal: upTo.length,
    leadsNew: upTo.filter((l) => inPeriod(brisbaneDateOf(l.created_at))).length,
    appointments: groups.filter((g) => AT_OR_PAST_APPOINTMENT.has(g.key)).length,
    inspections: groups.filter((g) => AT_OR_PAST_INSPECTION.has(g.key)).length,
    contractsIssued: contracts.length,
    contractsIssuedInPeriod: contracts.filter((s) => inPeriod(s.stage_date)).length,
    sales: sold.length,
    salesInPeriod: sold.filter((s) => inPeriod(s.stage_date)).length,
    stageGroups,
    states: countBy(upTo, (l) => (l.state ?? "").trim().toUpperCase() || "not given").map((x) => ({ state: x.key, count: x.count })),
    sources: countBy(upTo.filter((l) => inPeriod(brisbaneDateOf(l.created_at))), sourceLabel).map((x) => ({ label: x.key, count: x.count })),
    excludedTests: input.leads.length - real.length,
  };
}

// ── Rendering ────────────────────────────────────────────────────────────────

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function lines(s: string | undefined): string[] {
  return (s ?? "").split(/\r?\n/).map((x) => x.replace(/^\s*[-•*]\s*/, "").trim()).filter(Boolean);
}

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

const NAVY = "#0F4C5C";
const CELL = `padding:6px 10px;border:1px solid #d1d5db;font-family:${EMAIL_FONT};font-size:14px;vertical-align:top;`;
const HEAD = `${CELL}background:#f3f4f6;font-weight:bold;text-align:left;`;
const NUM = `${CELL}text-align:right;white-space:nowrap;`;
const H2 = `font-family:${EMAIL_FONT};font-size:16px;color:${NAVY};margin:22px 0 8px;`;
const P = `font-family:${EMAIL_FONT};font-size:14px;color:#111827;line-height:1.5;margin:0 0 10px;`;

export function buildGeoconReport(input: ReportInput): ReportOutput {
  const { from, to, asAt } = input;
  const f = computeFigures(input);
  const wk = weekLabel(from, to);
  const Wk = wk ? wk[0].toUpperCase() + wk.slice(1) : "";
  const period = rangeText(from, to);
  const subject = `NextKey weekly report to Geocon${wk ? `, ${wk}` : ""} (${shortRange(from, to)})`;

  const sourceText = f.sources.length ? f.sources.map((s) => `${s.count} ${s.label}`).join(", ") : "";
  const stateText = f.states.map((s) => `${s.state} ${s.count}`).join(", ");

  const summary: string[] = [
    `${plural(f.leadsTotal, "lead")} in our Geocon pipeline, ${f.leadsNew} new in the period`,
    `${plural(f.appointments, "buyer")} with an appointment booked or further along`,
  ];
  if (f.inspections) summary.push(`${plural(f.inspections, "inspection")} held with buyers`);
  if (f.contractsIssued) summary.push(`${plural(f.contractsIssued, "contract")} issued to date`);
  summary.push(f.sales ? `${plural(f.sales, "sale")} to date${f.salesInPeriod ? `, ${f.salesInPeriod} in the period` : ""}` : "No sales yet");

  const rows: [string, string, string, string][] = [
    ["Leads: new into the Geocon pipeline", String(f.leadsNew), String(f.leadsTotal), sourceText ? `New this period: ${sourceText}.` : ""],
    ["Appointments booked", "", String(f.appointments), "Buyers at or past the appointment stage."],
    ["Inspections", "", String(f.inspections), "Buyers who have toured the apartments."],
    ["Contracts issued", String(f.contractsIssuedInPeriod), String(f.contractsIssued), ""],
    ["Sales (exchanged)", String(f.salesInPeriod), String(f.sales), `Aim: ${GEOCON_SALES_TARGET}.`],
  ];

  const activity = lines(input.activity);
  const requests = lines(input.requests);
  const intro = `NextKey's report on the Geocon campaign for ${period}, taken from our Geocon ACT pipeline as at ${longDate(asAt, true)}.`;

  // ── HTML ──
  const h: string[] = [];
  h.push(`<div style="font-family:${EMAIL_FONT};font-size:14px;color:#111827;">`);
  h.push(`<p style="${P}">Hi Jack,</p>`);
  h.push(`<p style="${P}">Here is our report on the Geocon campaign for ${escapeHtml(period)}${wk ? ` (${escapeHtml(wk)})` : ""}, under clause 4.2(4) of the Springboard Partnership Agreement.</p>`);
  h.push(`<p style="${P}">In short:</p>`);
  h.push(`<ul style="font-family:${EMAIL_FONT};font-size:14px;margin:0 0 10px;padding-left:22px;">${summary.map((s) => `<li style="margin:0 0 4px;">${escapeHtml(s)}</li>`).join("")}</ul>`);
  h.push(`<h2 style="${H2}">Weekly report to Geocon${Wk ? `, ${escapeHtml(Wk)}` : ""}</h2>`);
  h.push(`<p style="${P}color:#4b5563;">${escapeHtml(intro)}</p>`);
  h.push(`<h3 style="${H2}font-size:15px;">Numbers for the period</h3>`);
  h.push(`<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 10px;">`);
  h.push(`<tr><th style="${HEAD}">Measure</th><th style="${HEAD}text-align:right;">Period</th><th style="${HEAD}text-align:right;">To date</th><th style="${HEAD}">Notes</th></tr>`);
  for (const [m, p, t, n] of rows) {
    h.push(`<tr><td style="${CELL}">${escapeHtml(m)}</td><td style="${NUM}">${escapeHtml(p || "–")}</td><td style="${NUM}">${escapeHtml(t)}</td><td style="${CELL}color:#4b5563;">${escapeHtml(n)}</td></tr>`);
  }
  h.push(`</table>`);
  h.push(`<h3 style="${H2}font-size:15px;">Where the ${f.leadsTotal} leads stand</h3>`);
  h.push(`<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin:0 0 10px;">`);
  h.push(`<tr><th style="${HEAD}">Stage</th><th style="${HEAD}text-align:right;">Leads</th><th style="${HEAD}">What it means</th></tr>`);
  for (const g of f.stageGroups) {
    h.push(`<tr><td style="${CELL}">${escapeHtml(g.label)}</td><td style="${NUM}">${g.count}</td><td style="${CELL}color:#4b5563;">${escapeHtml(g.meaning)}</td></tr>`);
  }
  h.push(`</table>`);
  h.push(`<p style="${P}color:#4b5563;">Home state: ${escapeHtml(stateText)}. Buyer details are shared once a buyer is registered under clause 7.</p>`);
  if (activity.length) {
    h.push(`<h3 style="${H2}font-size:15px;">Activity in the period</h3>`);
    h.push(`<ul style="font-family:${EMAIL_FONT};font-size:14px;margin:0 0 10px;padding-left:22px;">${activity.map((a) => `<li style="margin:0 0 4px;">${escapeHtml(a)}</li>`).join("")}</ul>`);
  }
  if (requests.length) {
    h.push(`<h3 style="${H2}font-size:15px;">From Geocon, please</h3>`);
    h.push(`<ul style="font-family:${EMAIL_FONT};font-size:14px;margin:0 0 10px;padding-left:22px;">${requests.map((a) => `<li style="margin:0 0 4px;">${escapeHtml(a)}</li>`).join("")}</ul>`);
  }
  h.push(`<p style="${P}">Questions: ${escapeHtml(GEOCON_CONTACT_LINE)}</p>`);
  h.push(`<p style="${P}">Kind regards,</p>`);
  if (input.signature) h.push(input.signature.html);
  h.push(`</div>`);

  // ── Plain text ──
  const t: string[] = [];
  t.push("Hi Jack,", "");
  t.push(`Here is our report on the Geocon campaign for ${period}${wk ? ` (${wk})` : ""}, under clause 4.2(4) of the Springboard Partnership Agreement.`, "");
  t.push("In short:", ...summary.map((s) => `- ${s}`), "");
  t.push(`WEEKLY REPORT TO GEOCON${Wk ? `, ${Wk.toUpperCase()}` : ""}`, intro, "");
  t.push("Numbers for the period (period / to date)");
  for (const [m, p, tt, n] of rows) t.push(`- ${m}: ${p || "–"} / ${tt}${n ? `. ${n}` : ""}`);
  t.push("", `Where the ${f.leadsTotal} leads stand`);
  for (const g of f.stageGroups) t.push(`- ${g.label}: ${g.count}. ${g.meaning}`);
  t.push("", `Home state: ${stateText}. Buyer details are shared once a buyer is registered under clause 7.`);
  if (activity.length) t.push("", "Activity in the period", ...activity.map((a) => `- ${a}`));
  if (requests.length) t.push("", "From Geocon, please", ...requests.map((a) => `- ${a}`));
  t.push("", `Questions: ${GEOCON_CONTACT_LINE}`, "", "Kind regards,");
  if (input.signature) t.push(input.signature.text);

  // ── Staff-only checks ──
  const warnings: string[] = [];
  const pipelineSold = f.stageGroups.find((g) => g.label === "Sold or under contract")?.count ?? 0;
  if (pipelineSold !== f.sales) {
    warnings.push(
      `The pipeline shows ${plural(pipelineSold, "lead")} as sold or under contract, but the Sales module has ${plural(f.sales, "exchanged sale")}. The report uses the Sales module; record the sale there (or correct the pipeline) before sending.`,
    );
  }
  const SALE_LABELS: Record<string, string> = { requested: "New", hold: "Reserved", eoi: "EOI signed", contract_issued: "Contract issued" };
  for (const s of input.sales) {
    if (SALE_LABELS[s.stage]) {
      const name = [s.project_name, s.unit_no].filter(Boolean).join(" ") || "A Geocon deal";
      warnings.push(`Sales module: ${name} is at "${SALE_LABELS[s.stage]}". If it has moved on (contract issued or exchanged), update it in Sales and prepare again.`);
    }
  }
  const other = f.stageGroups.find((g) => g.label === OTHER_GROUP.label);
  if (other) warnings.push(`${plural(other.count, "lead")} sit in a stage this report doesn't know; they show as "Other".`);
  if (f.excludedTests) warnings.push(`${plural(f.excludedTests, "test lead")} left out.`);
  warnings.push("Inspections and appointments are counted from each lead's current stage. Inspections not logged in the pipeline (e.g. ones run by Geocon) are not included: edit the figures if you know of more.");
  if (!input.signature) warnings.push("No email signature on file for you. Add yours in Settings, or sign it by hand, before sending (standing rule: every outward email carries the sender's signature).");

  return { subject, html: h.join("\n"), text: t.join("\n"), warnings, figures: f };
}
