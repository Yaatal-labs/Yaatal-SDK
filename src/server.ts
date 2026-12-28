// Server-only entry: `import { partnerAuth, kairmelAdmin } from "@yaatal-labs/client/server"`.
//
// Everything here holds a shared secret or an admin token. The main entry (`@yaatal-labs/client`) never
// imports this file, so a browser or mobile bundle cannot pick it up by accident. Run it on a
// backend only.

import { getEngineApiUrl, type EngineRuntimeEnv } from "./env.js";
import { EngineHttpClient, type FetchLike } from "./http.js";
import { KairmelApiError } from "./inference.js";
import { createYaatalClient, type YaatalClient } from "./client.js";

// ---------------------------------------------------------------------------------------------
// WhatsApp sign-in for partner platforms (Engine: controllers/whatsapp_partner_auth.rs)
// ---------------------------------------------------------------------------------------------

export interface PartnerAuthEnv extends EngineRuntimeEnv {
  ENGINE_AUTH_SECRET?: string;
}

export interface PartnerAuthOptions {
  /** The Engine origin. Also read from YAATAL_ENGINE_API_URL. */
  baseUrl?: string;
  /** The shared secret the Engine knows as ENGINE_AUTH_SECRET. Also read from ENGINE_AUTH_SECRET. */
  secret?: string;
  fetch?: FetchLike;
  env?: PartnerAuthEnv;
}

/** whatsapp_partner_auth.rs:56 StartResponse. */
export interface PartnerAuthStart {
  /** The attempt id: poll `status` with it and submit it to `verify`. */
  id: string;
  /** Deep link to show or open; the prefilled text is `LOGIN-{id}`. */
  whatsapp_url: string;
  expires_in_seconds: number;
}

/** whatsapp_partner_auth.rs:71 StatusResponse. */
export interface PartnerAuthStatus {
  status: "pending" | "code_sent" | "expired";
}

/** whatsapp_partner_auth.rs:84 VerifyResponse: the Engine's stable user id, never a token or a number. */
export interface PartnerAuthVerified {
  pid: string;
}

/** whatsapp_partner_auth.rs SessionResponse: a short Engine session for one user. */
export interface PartnerSession {
  /** An Engine JWT for that user. Use it for one action; ask again rather than store it. */
  token: string;
  expires_in_seconds: number;
}

export interface PartnerAuthClient {
  /** Open a sign-in attempt. */
  start(): Promise<PartnerAuthStart>;
  /** Has the code reached the user's WhatsApp yet? */
  status(id: string): Promise<PartnerAuthStatus>;
  /** Exchange the code the user read off their phone for their Engine `pid`. A wrong code is a 401. */
  verify(id: string, code: string): Promise<PartnerAuthVerified>;
  /**
   * Trade a user's `pid` for a short Engine session (15 minutes), to act for them: sell, read
   * their sales. Needs this partner's own secret (ENGINE_PARTNER_SECRETS on the Engine); the
   * shared legacy secret is refused. The user becomes a merchant if they weren't one.
   */
  session(pid: string): Promise<PartnerSession>;
  /**
   * A full client signed in as that user, from `session(pid)`. Pass `tenant` to act in a business
   * they are staff of (Engine ENGINE_TENANCY); without it they act in their own.
   */
  asUser(pid: string, tenant?: string): Promise<YaatalClient>;
}

const PARTNER_PREFIX = "/api/auth/whatsapp/partner";

export function createPartnerAuth(options: PartnerAuthOptions = {}): PartnerAuthClient {
  const env = options.env ?? runtimeEnv<PartnerAuthEnv>();
  const secret = options.secret ?? env.ENGINE_AUTH_SECRET;
  if (!secret) {
    throw new Error("partnerAuth needs the shared secret: secret or ENGINE_AUTH_SECRET.");
  }
  const http = new EngineHttpClient({
    baseUrl: options.baseUrl ?? getEngineApiUrl(env),
    fetch: options.fetch,
    headers: { "X-Engine-Auth-Secret": secret },
  });
  const session = (pid: string) =>
    http.request<PartnerSession>(`${PARTNER_PREFIX}/session`, { method: "POST", body: { pid } });
  return {
    start: () => http.request<PartnerAuthStart>(`${PARTNER_PREFIX}/start`, { method: "POST" }),
    status: id => http.request<PartnerAuthStatus>(`${PARTNER_PREFIX}/status`, { query: { id } }),
    verify: (id, code) =>
      http.request<PartnerAuthVerified>(`${PARTNER_PREFIX}/verify`, { method: "POST", body: { id, code } }),
    session,
    asUser: async (pid, tenant) =>
      createYaatalClient({
        baseUrl: options.baseUrl ?? getEngineApiUrl(env),
        ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
        ...(tenant === undefined ? {} : { tenant }),
        token: (await session(pid)).token,
      }),
  };
}

/** `partnerAuth` configured from the environment (ENGINE_AUTH_SECRET, YAATAL_ENGINE_API_URL), on first use. */
export const partnerAuth: PartnerAuthClient = {
  start: () => createPartnerAuth().start(),
  status: id => createPartnerAuth().status(id),
  verify: (id, code) => createPartnerAuth().verify(id, code),
  session: pid => createPartnerAuth().session(pid),
  asUser: (pid, tenant) => createPartnerAuth().asUser(pid, tenant),
};

// ---------------------------------------------------------------------------------------------
// Voice gateway (controllers/merchant.rs MerchantActor delegation)
// ---------------------------------------------------------------------------------------------

export interface VoiceGatewayEnv extends EngineRuntimeEnv {
  VOICE_GATEWAY_SERVICE_TOKEN?: string;
}

export interface VoiceGatewayOptions {
  /** The Engine user `pid` the call acts for (`X-Yaatal-Act-As`). */
  actAs: string;
  /**
   * The business it acts in. Required by an Engine running ENGINE_TENANCY (403 `tenant required`
   * without it), and that business must have granted the `voice_gateway` partner.
   */
  tenant?: string;
  /** The service token. Also read from VOICE_GATEWAY_SERVICE_TOKEN. Server-side only. */
  token?: string;
  baseUrl?: string;
  fetch?: FetchLike;
  env?: VoiceGatewayEnv;
}

/**
 * A client for the trusted voice gateway acting for one merchant. Only the merchant read routes
 * and the proposal routes accept it (`client.merchant`, not the dashboard); confirmations it makes
 * are recorded as said by voice.
 */
export function createVoiceGatewayClient(options: VoiceGatewayOptions): YaatalClient {
  const env = options.env ?? runtimeEnv<VoiceGatewayEnv>();
  const token = options.token ?? env.VOICE_GATEWAY_SERVICE_TOKEN;
  if (!token) {
    throw new Error("createVoiceGatewayClient needs the service token: token or VOICE_GATEWAY_SERVICE_TOKEN.");
  }
  if (!options.actAs) {
    throw new Error("createVoiceGatewayClient needs actAs, the Engine user pid it acts for.");
  }
  return createYaatalClient({
    baseUrl: options.baseUrl ?? getEngineApiUrl(env),
    ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
    ...(options.tenant === undefined ? {} : { tenant: options.tenant }),
    token,
    headers: { "X-Yaatal-Act-As": options.actAs },
  });
}

// ---------------------------------------------------------------------------------------------
// Kairmel admin (token gateway: apps/token-gateway/src/index.ts)
// ---------------------------------------------------------------------------------------------

const DEFAULT_KAIRMEL_URL = "https://api.kairmel.com";

export interface KairmelAdminEnv {
  KAIRMEL_API_URL?: string;
  KAIRMEL_ADMIN_TOKEN?: string;
}

export interface KairmelAdminOptions {
  /** The Kairmel API origin. Also read from KAIRMEL_API_URL; defaults to https://api.kairmel.com. */
  baseUrl?: string;
  /** The admin token, or the issuer token (which reaches only the account and key routes). Also read from KAIRMEL_ADMIN_TOKEN. */
  adminToken?: string;
  fetch?: FetchLike;
  env?: KairmelAdminEnv;
}

/** Contract C1: the account a gateway holds for an Engine user. */
export interface KairmelAccountByPid {
  id: string;
  engine_pid: string;
  /** False when the account already existed. */
  created: boolean;
  balance_xof: number;
}

/** `POST /admin/accounts/:id/keys`: the raw key is shown once. */
export interface KairmelCreatedKey {
  key_id: string;
  api_key: string;
}

export interface KairmelAdminClient {
  /** Idempotent: finds or creates the gateway account keyed by an Engine user pid (a UUID). */
  upsertAccountByPid(pid: string, options?: { name?: string }): Promise<KairmelAccountByPid>;
  /** Mint another API key on an account. The raw key is returned once. */
  createKey(accountId: string, label: string): Promise<KairmelCreatedKey>;
}

export function createKairmelAdmin(options: KairmelAdminOptions = {}): KairmelAdminClient {
  const env = options.env ?? runtimeEnv<KairmelAdminEnv>();
  const adminToken = options.adminToken ?? env.KAIRMEL_ADMIN_TOKEN;
  if (!adminToken) {
    throw new Error("kairmelAdmin needs an admin token: adminToken or KAIRMEL_ADMIN_TOKEN.");
  }
  const baseUrl = (options.baseUrl ?? env.KAIRMEL_API_URL ?? DEFAULT_KAIRMEL_URL).replace(/\/+$/, "");
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);

  async function send<T>(method: string, path: string, body: unknown): Promise<T> {
    const headers = new Headers({ Authorization: `Bearer ${adminToken}` });
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers.set("Content-Type", "application/json");
      init.body = JSON.stringify(body);
    }
    const response = await fetchImpl(`${baseUrl}${path}`, init);
    const text = await response.text();
    let parsed: unknown = text;
    try { parsed = JSON.parse(text); } catch { /* plain-text error */ }
    if (!response.ok) throw new KairmelApiError(response.status, parsed);
    return parsed as T;
  }

  return {
    upsertAccountByPid: (pid, opts = {}) =>
      send<KairmelAccountByPid>(
        "PUT",
        `/admin/accounts/by-pid/${encodeURIComponent(pid)}`,
        opts.name === undefined ? undefined : { name: opts.name },
      ),
    createKey: (accountId, label) =>
      send<KairmelCreatedKey>("POST", `/admin/accounts/${encodeURIComponent(accountId)}/keys`, { label }),
  };
}

/** `kairmelAdmin` configured from the environment (KAIRMEL_ADMIN_TOKEN, KAIRMEL_API_URL), on first use. */
export const kairmelAdmin: KairmelAdminClient = {
  upsertAccountByPid: (pid, options) => createKairmelAdmin().upsertAccountByPid(pid, options),
  createKey: (accountId, label) => createKairmelAdmin().createKey(accountId, label),
};

export { KairmelApiError };

function runtimeEnv<T>(): T {
  const runtime = globalThis as typeof globalThis & { process?: { env?: T } };
  return runtime.process?.env ?? ({} as T);
}
