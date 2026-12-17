// Compile-only check (run by contracts.test.mjs): real shapes from the fronts must satisfy the contract types.
import type {
  BusinessProfile,
  BusinessProfileChange,
  ContractProposal,
  Device,
  EpisodicMemory,
  OwnerReport,
  PeriodicMemory,
  TeamMember,
  VoiceProfile,
} from "../src/contracts.js";

// Trimmed from Growth-loop-lab voice-cf/biz/riverbend.json (a made-up demo business).
export const profile: BusinessProfile = {
  name: "Riverbend Sports Academy",
  assistant: "Tara",
  role: "demo",
  kind: "demo, fictional business",
  contact: { address: "48 Demo Lane, Springfield (made-up address)", phone: "555-0142", website: "riverbendsports.example" },
  hours: ["Open daily from 7 AM."],
  offers: [
    { id: "open-play", name: "Open play", price: "$12", note: "Walk in and team up." },
    { id: "badminton", name: "Badminton court rental", columns: ["Time", "Day", "Night"], rows: [["1 hour", "$20", "$25"]] },
  ],
  notices: [],
  facts: ["Sports: indoor badminton, indoor soccer on turf, and pickleball."],
  unknown: ["pickleball prices"],
};

export const change: BusinessProfileChange = {
  biz: "riverbend",
  base_version: 3,
  summary: "Night rate for 1 hour",
  ops: [{ op: "set_cell", id: "badminton", row: 0, col: 2, value: "$28" }, { op: "set_name", value: "Riverbend Sports" }],
};

export const proposal: ContractProposal<"business_profile_change"> = {
  id: "p1", kind: "business_profile_change", tool: null, change, rationale: "Owner asked on WhatsApp",
  evidence_runs: 0, status: "Proposed", created_at: "2026-12-17T10:00:00Z", decided_at: null, decided_by: null,
};

export const member: TeamMember = {
  team_id: "t1", user_id: "221700000000", name: null, role: "approver", scope: "riverbend,amazon",
  status: "active", added_at: "2026-12-01T00:00:00Z", removed_at: null,
};

export const device: Device = {
  id: "d1", team_id: "t1", owner_user_id: "221700000000", kind: "phone", name: "Shop phone",
  status: "connected", shared_with: "owner", created_at: "2026-12-01T00:00:00Z", last_seen_at: null,
};

export const episode: EpisodicMemory = {
  scope: { kind: "device", id: "d1" }, date: "2026-12-17",
  entries: [{ at: "2026-12-17T10:00:00Z", text: "Booked a court for 6 PM.", source: "whatsapp" }],
};

export const week: PeriodicMemory = {
  scope: { kind: "business", id: "riverbend" }, period: "week", period_start: "2026-12-14", period_end: "2026-12-20",
  summary: "12 bookings, 2 price changes approved.", episode_dates: ["2026-12-14", "2026-12-15"], created_at: "2026-12-21T00:00:00Z",
};

// The voice-brief baseline from Growth-loop-lab PR #100.
export const voice: VoiceProfile = {
  scope: { kind: "business", id: "riverbend" }, language: "en", engine: "workers-ai", model: "@cf/deepgram/aura-2-en",
  speaker: "orpheus", pace: null, max_chars: 600, format: "ogg_opus", prompts: ["Spoken words only: no links, paths or lists."],
};

export const report: OwnerReport = {
  team_id: "t1", biz: null, source: "amazon", cadence: "weekly", mode: "demo",
  period_start: "2026-12-07", period_end: "2026-12-14", title: "Weekly Amazon report, last 7 days",
  sections: [{ title: "Orders", lines: ["Orders: 9", "Revenue: 412.50 USD"] }], pending_approvals: 1, created_at: "2026-12-14T13:00:00Z",
};

// @ts-expect-error an unknown op must not type-check
export const badOp: BusinessProfileChange["ops"][number] = { op: "set_price", id: "x", value: "$1" };
