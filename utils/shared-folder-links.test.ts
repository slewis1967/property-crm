import { describe, expect, it } from "vitest";
import {
  DEFAULT_TTL_DAYS,
  MAX_TTL_DAYS,
  isFilesPortalPath,
  isPublicFilesRoute,
  isWithinShare,
  linkStatus,
  linkUsable,
  parseTtlDays,
  shareBreadcrumbs,
} from "./shared-folder-links";
import { isPublicFilesRoute as proxyIsPublicFilesRoute } from "../proxy";
import { indexById, type TreeNode } from "./shared-folder";

// Tree:  Clients ─┬─ Smith ── Contracts ── contract.pdf
//                 └─ Jones ── jones.pdf
//        Trashed (deleted) ── secret.pdf
const folders: TreeNode[] = [
  { id: "clients", parent_id: null, kind: "folder", name: "Clients", deleted_at: null },
  { id: "smith", parent_id: "clients", kind: "folder", name: "Smith", deleted_at: null },
  { id: "contracts", parent_id: "smith", kind: "folder", name: "Contracts", deleted_at: null },
  { id: "jones", parent_id: "clients", kind: "folder", name: "Jones", deleted_at: null },
  { id: "trashed", parent_id: "smith", kind: "folder", name: "Old", deleted_at: "2026-11-01T00:00:00Z" },
];
const byId = indexById(folders);
const file = (id: string, parent: string, deleted_at: string | null = null): TreeNode => ({
  id,
  parent_id: parent,
  kind: "file",
  name: id,
  deleted_at,
});

describe("isWithinShare", () => {
  it("allows the root itself and anything beneath it", () => {
    expect(isWithinShare("smith", byId.get("smith")!, byId)).toBe(true);
    expect(isWithinShare("smith", byId.get("contracts")!, byId)).toBe(true);
    expect(isWithinShare("smith", file("contract.pdf", "contracts"), byId)).toBe(true);
  });

  it("refuses siblings and parents of the shared folder", () => {
    expect(isWithinShare("smith", file("jones.pdf", "jones"), byId)).toBe(false);
    expect(isWithinShare("smith", byId.get("jones")!, byId)).toBe(false);
    expect(isWithinShare("smith", byId.get("clients")!, byId)).toBe(false);
  });

  it("refuses trashed items and anything under a trashed folder", () => {
    expect(isWithinShare("smith", file("gone.pdf", "contracts", "2026-11-01T00:00:00Z"), byId)).toBe(false);
    expect(isWithinShare("smith", file("secret.pdf", "trashed"), byId)).toBe(false);
  });

  it("refuses orphans and survives a cycle", () => {
    expect(isWithinShare("smith", file("x", "missing-folder"), byId)).toBe(false);
    const loop = indexById<TreeNode>([
      { id: "a", parent_id: "b", kind: "folder", deleted_at: null },
      { id: "b", parent_id: "a", kind: "folder", deleted_at: null },
    ]);
    expect(isWithinShare("root", file("f", "a"), loop)).toBe(false);
  });
});

describe("shareBreadcrumbs", () => {
  it("never reveals folders above the shared root", () => {
    expect(shareBreadcrumbs("smith", "smith", byId)).toEqual([]);
    expect(shareBreadcrumbs("smith", "contracts", byId)).toEqual([{ id: "contracts", name: "Contracts" }]);
  });
});

describe("link lifetime", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  it("is usable only before expiry and while not revoked", () => {
    expect(linkUsable({ revoked_at: null, expires_at: "2026-12-02T00:00:00Z" }, now)).toBe(true);
    expect(linkUsable({ revoked_at: null, expires_at: "2026-11-30T00:00:00Z" }, now)).toBe(false);
    expect(linkUsable({ revoked_at: "2026-11-30T00:00:00Z", expires_at: "2027-01-01T00:00:00Z" }, now)).toBe(false);
    expect(linkUsable({ revoked_at: null, expires_at: "not a date" }, now)).toBe(false);
    expect(linkStatus({ revoked_at: "x", expires_at: "2027-01-01T00:00:00Z" }, now)).toBe("revoked");
    expect(linkStatus({ revoked_at: null, expires_at: "2026-11-30T00:00:00Z" }, now)).toBe("expired");
  });

  it("clamps the requested ttl", () => {
    expect(parseTtlDays(undefined)).toBe(DEFAULT_TTL_DAYS);
    expect(parseTtlDays("abc")).toBe(DEFAULT_TTL_DAYS);
    expect(parseTtlDays(0)).toBe(1);
    expect(parseTtlDays("7")).toBe(7);
    expect(parseTtlDays(100000)).toBe(MAX_TTL_DAYS);
  });
});

describe("public carve-out", () => {
  it("covers the recipient page and its token APIs", () => {
    for (const p of ["/files", "/files/abc123", "/api/files/abc123", "/api/files/abc123/download"]) {
      expect(isPublicFilesRoute(p)).toBe(true);
    }
    expect(proxyIsPublicFilesRoute).toBe(isPublicFilesRoute);
    expect(isFilesPortalPath("/files/abc123")).toBe(true);
  });

  it("never covers the staff side or lookalikes", () => {
    for (const p of [
      "/shared-folder",
      "/api/shared-folder",
      "/api/shared-folder/x/links",
      "/filesystem",
      "/api/files",
      "/api/filesx/abc",
    ]) {
      expect(isPublicFilesRoute(p)).toBe(false);
    }
    expect(isFilesPortalPath("/filesystem")).toBe(false);
    expect(isFilesPortalPath("/shared-folder")).toBe(false);
  });
});
