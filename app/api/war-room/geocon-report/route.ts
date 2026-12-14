/**
 * POST /api/war-room/geocon-report
 *   Body: { from?: "YYYY-MM-DD", to?: "YYYY-MM-DD", activity?: string, requests?: string }
 *   Builds the weekly report to Geocon (Springboard Partnership Agreement
 *   cl 4.2(4)) as an email body to copy and paste. Sends nothing.
 *
 * Leads come from the NEXUS "Geocon ACT" pipeline, sales from the Sales
 * module (partner_enquiries). Period defaults to the last complete
 * Saturday–Friday week. STAFF only (Cloudflare Access).
 */
import { NextResponse } from "next/server";
import { supabase } from "../../../../utils/supabase";
import { requireStaff, readJson } from "../../admin/introducers/_shared";
import { brisbaneDate } from "../../sales/_shared";
import { getCachedLeads } from "../../../../utils/nexus-leads-cache";
import { getOwnSignatureFields, renderSignature } from "../../../../utils/email-signature";
import {
  buildGeoconReport,
  defaultPeriod,
  GEOCON_PIPELINE_ID,
  GEOCON_REPORT_CC,
  GEOCON_REPORT_TO,
  isYmd,
  type ReportLead,
  type ReportSale,
} from "../../../../utils/geocon-report";

export const dynamic = "force-dynamic";

const GEOCON_RE = /geocon|grande|gateway|mort street/i;

type DealRow = {
  id: string;
  stage: string;
  stage_updated_at: string | null;
  updated_at: string | null;
  developer_name: string | null;
  project_name: string | null;
  unit_no: string | null;
  lot_summary: Record<string, unknown> | null;
};

async function loadGeoconSales(): Promise<{ sales: ReportSale[]; error: string | null }> {
  const { data, error } = await supabase
    .from("partner_enquiries")
    .select("id,stage,stage_updated_at,updated_at,developer_name,project_name,unit_no,lot_summary")
    .limit(1000);
  if (error) return { sales: [], error: error.message };
  const sales = ((data ?? []) as DealRow[])
    .filter((r) => {
      const estate = typeof r.lot_summary?.estate_name === "string" ? (r.lot_summary.estate_name as string) : "";
      return GEOCON_RE.test([r.developer_name, r.project_name, estate].filter(Boolean).join(" "));
    })
    .map((r) => {
      const ts = r.stage_updated_at ?? r.updated_at;
      return {
        id: r.id,
        stage: r.stage,
        project_name: r.project_name,
        unit_no: r.unit_no,
        stage_date: ts ? brisbaneDate(new Date(ts)) : null,
      };
    });
  return { sales, error: null };
}

export async function POST(req: Request) {
  const auth = await requireStaff(req);
  if (auth instanceof NextResponse) return auth;
  const body = await readJson(req);
  if (body instanceof NextResponse) return body;

  const asAt = brisbaneDate();
  const def = defaultPeriod(asAt);
  const from = isYmd(body.from) ? body.from : def.from;
  const to = isYmd(body.to) ? body.to : def.to;
  if (from > to) return NextResponse.json({ ok: false, error: "The start date is after the end date." }, { status: 400 });

  const [{ leads, error: leadsError }, { sales, error: salesError }, sigFields] = await Promise.all([
    getCachedLeads<ReportLead & { pipeline_id: string | null }>(),
    loadGeoconSales(),
    getOwnSignatureFields(auth),
  ]);
  if (leadsError) {
    return NextResponse.json({ ok: false, error: `Couldn't read the Geocon pipeline from NEXUS: ${leadsError}` }, { status: 503 });
  }

  const report = buildGeoconReport({
    from,
    to,
    asAt,
    leads: leads.filter((l) => l.pipeline_id === GEOCON_PIPELINE_ID),
    sales,
    activity: typeof body.activity === "string" ? body.activity.slice(0, 5000) : "",
    requests: typeof body.requests === "string" ? body.requests.slice(0, 5000) : "",
    signature: sigFields ? renderSignature(sigFields) : null,
  });
  if (salesError) report.warnings.unshift(`Couldn't read the Sales module (${salesError}); contracts and sales show as 0.`);

  return NextResponse.json({
    ok: true,
    from,
    to,
    asAt,
    to_address: GEOCON_REPORT_TO,
    cc_address: GEOCON_REPORT_CC,
    ...report,
  });
}
