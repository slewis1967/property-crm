import FilesClient from "./FilesClient";

// PUBLIC page — no auth. Reachable by an external recipient once a Cloudflare
// Access BYPASS app exists for /files/* and /api/files/*. No app chrome
// (AppShell renders /files/* standalone). All data comes through the
// token-scoped API.
export const dynamic = "force-dynamic";

export default async function SharedFilesPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <FilesClient token={token} />;
}
