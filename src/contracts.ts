// Shared contracts for every front on the same stack: Boo Teams (Comma fork), gloop-operator, welines and YAATAL apps.
// Types only: the Engine has no routes for these yet, so there is no client here. Each block names the code it was
// read from. ponytail: wire shapes copy what already runs (strings, not enums with new spellings) so a front can adopt a
// type without a migration; tighten them when the Engine owns the data.
import type { HarnessProposal, ProposalStatus } from "./harness.js";

export const CONTRACTS_VERSION = "yaatal.contracts.v1";

// ---------- Teams and access ----------
// From gloop-operator `op_owners` / `op_invites` (operator/schema.sql). Comma's workspace roles (owner, admin, member,
// viewer) map onto these as owner/admin -> approver, member -> staff, viewer -> viewer.

/** approver: approves changes and manages the team. staff: asks, drafts, proposes. viewer: asks only. */
export type TeamRole = "approver" | "staff" | "viewer";

/** From Comma `comma_workspace_memberships.status`. Removing a member keeps the row so revocation is auditable. */
export type MembershipStatus = "active" | "invited" | "removed";

/** "*" for everything the team manages, or a comma list of business ids (and "amazon"), as `op_owners.scope`. */
export type AccessScope = string;

export interface TeamMember {
  team_id: string;
  /** The person's id on their channel: a Telegram chat id, a WhatsApp number, a Comma user id. */
  user_id: string;
  name: string | null;
  role: TeamRole;
  scope: AccessScope;
  status: MembershipStatus;
  added_at: string;
  removed_at: string | null;
}

/** Single-use invite. The operator gives 2 days, or 7 for onboarding. */
export interface TeamInvite {
  code: string;
  team_id: string;
  role: TeamRole;
  scope: AccessScope;
  created_by: string;
  expires_at: string;
  used_by: string | null;
  used_at: string | null;
}

export function inScope(scope: AccessScope, item: string): boolean {
  return scope === "*" || scope.split(",").map((s) => s.trim()).includes(item);
}

/** Active approver whose scope covers `biz`. */
export function canApprove(member: TeamMember, biz: string): boolean {
  return member.status === "active" && member.role === "approver" && inScope(member.scope, biz);
}

/**
 * The team role for an Engine business role (`@yaatal-labs/client/tenants`). The Engine has no
 * viewer yet, and a partner is a service, not a team member, so it maps to nothing.
 */
export function teamRoleFromTenantRole(role: "owner" | "staff" | "partner"): TeamRole | undefined {
  return role === "owner" ? "approver" : role === "staff" ? "staff" : undefined;
}

/** The operator's /remove rule: a team never loses its last active approver. */
export function canRemoveMember(members: TeamMember[], userId: string): boolean {
  const target = members.find((m) => m.user_id === userId && m.status !== "removed");
  if (!target) return false;
  if (target.role !== "approver") return true;
  return members.filter((m) => m.status === "active" && m.role === "approver").length > 1;
}

// ---------- Devices ----------
// From Comma: every Device records `owner_user_id` (SalixStore.StationDeviceLookup) and is scoped to one Group (team);
// the owner sets its access in Settings > Devices; a phone or simulator's first lease in a conversation needs the
// owner's approval (docs/architecture/DOMAIN_CONCEPTS.md). Operator and welines have no devices yet.

/** ponytail: guessed list from Comma's computers, Android phones, iOS simulators and Group VMs, plus the YAATAL box. */
export type DeviceKind = "computer" | "phone" | "simulator" | "cloud_vm" | "box";

export type DeviceStatus = "connected" | "offline" | "revoked";

export interface Device {
  id: string;
  team_id: string;
  /** The member who installed it. Only they change its access or approve a lease. */
  owner_user_id: string;
  kind: DeviceKind;
  name: string;
  status: DeviceStatus;
  /** Who else may use it: "owner" alone, or the whole team. */
  shared_with: "owner" | "team";
  created_at: string;
  last_seen_at: string | null;
}

/** Change payload of a `device_lease` proposal: an agent asks to use someone's device; the device owner decides. */
export interface DeviceLeaseChange {
  device_id: string;
  requested_by: string;
  /** e.g. "android_phone", "ios_simulator", "shell" (Comma's capability names). */
  capability: string;
  reason: string;
}

// ---------- Memory ----------
// From Comma's agent memory (salix_agent/tools/memory.ex): a daily journal at /memory/episodes/YYYY-MM-DD.md, semantic
// files (user, agent, people, glossary), and one note per machine at /memory/semantic/environments/<alias>.md.
// Operator memory today is chat history and a pi-agent notes table, with no episodes.

/** Whose memory this is. A device note uses kind "device", which gives the device -> owner link Comma lacks. */
export interface MemoryScope {
  kind: "user" | "team" | "business" | "device";
  id: string;
}

/** One dated journal: what happened that day, in order. Comma's /memory/episodes/YYYY-MM-DD.md. */
export interface EpisodicMemory {
  scope: MemoryScope;
  /** YYYY-MM-DD in the scope's time zone. */
  date: string;
  entries: Array<{ at: string; text: string; source: string | null }>;
}

/** Comma's semantic files; `environment` is the per-device note. */
export type SemanticMemoryKind = "user" | "agent" | "people" | "glossary" | "environment";

export interface SemanticMemory {
  scope: MemoryScope;
  kind: SemanticMemoryKind;
  text: string;
  updated_at: string;
}

/**
 * NEW (no source runs this yet): a rollup of episodes over a day, week or month, so a sessionless agent starts from a
 * short summary instead of every episode. Closest existing thing is Comma's Dreaming review (daily or weekly, off by
 * default). ponytail: plain text summary; add structured fields once a front writes these.
 */
export interface PeriodicMemory {
  scope: MemoryScope;
  period: "day" | "week" | "month";
  /** YYYY-MM-DD, inclusive. */
  period_start: string;
  period_end: string;
  summary: string;
  /** Dates of the episodes it was made from. */
  episode_dates: string[];
  created_at: string;
}

// ---------- Voice profile ----------
// From Growth-loop-lab PR #100 (operator/voice.js, open): en Deepgram Aura-2 "orpheus", es "celeste", fr Cartesia,
// the voice's own pace, one clip of at most 600 characters, OGG/Opus so WhatsApp plays a voice note.

export interface VoiceProfile {
  scope: MemoryScope;
  /** BCP 47 code: "en", "fr", "es", "wo", ... */
  language: string;
  /** "workers-ai", "cartesia", ... */
  engine: string;
  model: string | null;
  speaker: string | null;
  /** Speed multiplier; null keeps the voice's own pace. */
  pace: number | null;
  max_chars: number;
  format: "ogg_opus" | "mp3";
  /** Spoken-style rules given to the model, e.g. "no links, paths or lists". */
  prompts: string[];
}

// ---------- Business profile ----------
// The live JSON in D1 `biz.data` (Growth-loop-lab voice-cf/biz/*.json), read by the site, the phone agents and Boo.

export interface BusinessOffer {
  /** Slug: ^[a-z][a-z0-9-]{1,40}$ */
  id: string;
  name: string;
  price?: string;
  note?: string;
  /** A price table: up to 4 columns, 12 rows; column 0 is the row label. */
  columns?: string[];
  rows?: string[][];
}

export interface BusinessProfile {
  name: string;
  tagline?: string;
  /** The agent's name for this business, e.g. "Tara". */
  assistant: string;
  role: string;
  kind: string;
  contact: { address?: string; phone?: string; website?: string; book?: string };
  hours: string[];
  offers: BusinessOffer[];
  notices: Array<{ text: string; until?: string }>;
  facts: string[];
  /** What the agent must not answer: "the team confirms". */
  unknown: string[];
}

/** The ops `applyOps` (voice-cf/worker.js) accepts, plus `set_name` (operator/worker.js). */
export type BusinessProfileOp =
  | { op: "set_name"; value: string }
  | { op: "add_offer"; offer: BusinessOffer }
  | { op: "set_offer"; id: string; fields: Partial<Omit<BusinessOffer, "id">> }
  | { op: "remove_offer"; id: string }
  | { op: "set_cell"; id: string; row: number; col: number; value: string }
  | { op: "add_notice"; text: string; until?: string }
  | { op: "remove_notice"; index: number }
  | { op: "set_hours"; lines: string[] }
  | { op: "set_facts"; lines: string[] }
  | { op: "set_unknown"; lines: string[] };

/** Change payload of a `business_profile_change` proposal. Applies only if the profile is still at `base_version`. */
export interface BusinessProfileChange {
  biz: string;
  base_version: number;
  summary: string;
  ops: BusinessProfileOp[];
}

// ---------- Owner report ----------
// From the operator's weekly Amazon report (amzReport, Mondays 13:00 UTC): a title, lines, and how many changes wait.

export interface OwnerReport {
  team_id: string;
  biz: string | null;
  /** "amazon", "calls", "orders", ... */
  source: string;
  cadence: "daily" | "weekly";
  /** "demo" marks made-up data, as the operator's demo store does. */
  mode: "live" | "demo";
  period_start: string;
  period_end: string;
  title: string;
  sections: Array<{ title: string; lines: string[] }>;
  /** Proposals still at Proposed when the report was made. */
  pending_approvals: number;
  created_at: string;
}

// ---------- Approval: the existing Harness proposal, typed per contract ----------
// One approval model for everything: propose, the Engine holds it, an approver disposes (harness.ts). The operator's
// op_actions and biz_changes tables keep the same flow in lowercase; `proposalStatus` reads both spellings.

export interface ContractChanges {
  business_profile_change: BusinessProfileChange;
  device_lease: DeviceLeaseChange;
  /** Add, change or remove a member. Removing the last approver must be refused (canRemoveMember). */
  member_change: { team_id: string; user_id: string; role: TeamRole | null; scope: AccessScope | null; remove: boolean };
}

export type ContractProposalKind = keyof ContractChanges;

export type ContractProposal<K extends ContractProposalKind = ContractProposalKind> = Omit<HarnessProposal, "kind" | "change"> & {
  kind: K;
  change: ContractChanges[K];
};

/** Narrows by kind only; the change payload is trusted as the Engine stored it. */
export function isContractProposal<K extends ContractProposalKind>(p: HarnessProposal, kind: K): p is HarnessProposal & ContractProposal<K> {
  return p.kind === kind && p.change !== null && typeof p.change === "object";
}

export function proposalStatus(s: string): ProposalStatus | null {
  const v = s.toLowerCase();
  return v === "proposed" ? "Proposed" : v === "approved" ? "Approved" : v === "rejected" ? "Rejected" : null;
}
