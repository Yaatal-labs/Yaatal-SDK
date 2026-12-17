// Shared contracts: access rules shared by every front, and a type check against real shapes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canApprove, canRemoveMember, inScope, isContractProposal, proposalStatus } from "../dist/index.js";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const member = (user_id, role, scope = "*", status = "active") =>
  ({ team_id: "t1", user_id, name: null, role, scope, status, added_at: "2026-12-01T00:00:00Z", removed_at: null });

test("contracts: scope is '*' or a comma list", () => {
  assert.equal(inScope("*", "azad"), true);
  assert.equal(inScope("riverbend, amazon", "amazon"), true);
  assert.equal(inScope("riverbend", "azad"), false);
});

test("contracts: only active approvers in scope approve", () => {
  assert.equal(canApprove(member("a", "approver", "riverbend"), "riverbend"), true);
  assert.equal(canApprove(member("a", "approver", "riverbend"), "azad"), false);
  assert.equal(canApprove(member("s", "staff"), "riverbend"), false);
  assert.equal(canApprove(member("a", "approver", "*", "removed"), "riverbend"), false);
});

test("contracts: the last active approver cannot be removed", () => {
  const team = [member("a", "approver"), member("s", "staff"), member("b", "approver", "*", "removed")];
  assert.equal(canRemoveMember(team, "a"), false);
  assert.equal(canRemoveMember(team, "s"), true);
  assert.equal(canRemoveMember(team, "nobody"), false);
  assert.equal(canRemoveMember([...team, member("c", "approver")], "a"), true);
});

test("contracts: proposals reuse the Harness flow", () => {
  const p = { id: "p1", kind: "device_lease", tool: null, change: { device_id: "d1" }, rationale: "", evidence_runs: 0,
    status: "Proposed", created_at: "x", decided_at: null, decided_by: null };
  assert.equal(isContractProposal(p, "device_lease"), true);
  assert.equal(isContractProposal(p, "business_profile_change"), false);
  assert.equal(isContractProposal({ ...p, change: null }, "device_lease"), false);
  assert.equal(proposalStatus("proposed"), "Proposed");
  assert.equal(proposalStatus("Approved"), "Approved");
  assert.equal(proposalStatus("cancelled"), null);
});

test("contracts: real shapes from the fronts type-check", () => {
  const tsc = join(root, "node_modules", "typescript", "bin", "tsc");
  execFileSync(process.execPath, [tsc, "--noEmit", "--strict", "--exactOptionalPropertyTypes", "--target", "ES2022",
    "--module", "ES2022", "--moduleResolution", "Bundler", join(root, "test", "contracts-fixtures.ts")], { stdio: "pipe" });
});
