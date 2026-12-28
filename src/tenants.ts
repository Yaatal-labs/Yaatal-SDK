import { YaatalApiError, type EngineHttpClient } from "./http.js";

/**
 * Engine roles inside a business (controllers/tenants.rs). `owner` approves changes and manages
 * the business; `staff` reads and proposes; `partner` is a service the owner let in (for example
 * `voice_gateway`, the phone agents' token).
 */
export type TenantRole = "owner" | "staff" | "partner";

/** A business the signed-in user is in, as `GET /api/tenants` lists it. */
export interface Tenant {
  slug: string;
  name: string;
  /** The caller's own role in it. */
  role: TenantRole;
  /** Paused by the operator: merchant calls in it answer 403 `tenant paused`. */
  paused: boolean;
  /** Cap on active people, owner included. */
  max_members: number;
  created_at: string;
}

/** Someone or something allowed to act in a business. */
export interface TenantMember {
  /** `user:<pid>` for a person, `partner:<name>` for a service. */
  principal: string;
  role: TenantRole;
  created_at: string;
}

export interface CreateTenantRequest {
  /** 3 to 40 of a-z, 0-9 and "-", not starting or ending with "-". Unique on the Engine. */
  slug: string;
  /** 1 to 80 characters. */
  name: string;
}

/**
 * Why the Engine refused a call because of the business it names (all 403), or `owner only` from
 * the management routes. An unknown business and one the caller is not in both read
 * `tenant access denied`, so a caller can't probe which businesses exist.
 */
export type TenantRefusal =
  | "tenant access denied"
  | "tenant paused"
  | "tenant required"
  | "owner approval required"
  | "owner only";

const REFUSALS: readonly TenantRefusal[] = [
  "tenant access denied",
  "tenant paused",
  "tenant required",
  "owner approval required",
  "owner only",
];

/** The tenancy reason behind a refused call, or `undefined` when the error is something else. */
export function tenantRefusal(error: unknown): TenantRefusal | undefined {
  if (!(error instanceof YaatalApiError) || error.status !== 403) return undefined;
  const code = (error.body as { error?: unknown } | null)?.error;
  return REFUSALS.find(refusal => refusal === code);
}

const BASE = "/api/tenants";
const seg = (value: string) => encodeURIComponent(value);

/**
 * Manage businesses (Engine ENGINE_TENANCY). Every call uses the signed-in user's own token and
 * never sends `X-Yaatal-Tenant`. Only the owner manages members and partners; others get 403
 * `owner only`. Pausing and member caps are operator levers on the Engine host, not here.
 */
export class TenantsClient {
  constructor(private readonly http: EngineHttpClient) {}

  /**
   * Whether this Engine runs multi-tenancy. The routes are only mounted with ENGINE_TENANCY on,
   * so a 404 means off; any other failure is thrown.
   */
  async available(): Promise<boolean> {
    try {
      await this.list();
      return true;
    } catch (error) {
      if (error instanceof YaatalApiError && error.status === 404) return false;
      throw error;
    }
  }

  /** Create a business owned by the signed-in user (one per user). 409 when the slug is taken. */
  create(request: CreateTenantRequest): Promise<Tenant> {
    return this.http.request<Tenant>(BASE, { method: "POST", body: request, tenant: null });
  }

  /** The businesses the signed-in user is in, with their role in each. */
  async list(): Promise<Tenant[]> {
    const { tenants } = await this.http.request<{ tenants: Tenant[] }>(BASE, { tenant: null });
    return tenants;
  }

  /** Active members and partners of a business (owner only). */
  async members(slug: string): Promise<TenantMember[]> {
    const { members } = await this.http.request<{ members: TenantMember[] }>(
      `${BASE}/${seg(slug)}/members`,
      { tenant: null },
    );
    return members;
  }

  /**
   * Add a person as staff by their Engine `pid` (owner only). Adding someone already active
   * returns them unchanged; 409 `member limit reached` past the business's cap.
   */
  addMember(slug: string, pid: string): Promise<TenantMember> {
    return this.http.request<TenantMember>(`${BASE}/${seg(slug)}/members`, {
      method: "POST",
      body: { pid, role: "staff" },
      tenant: null,
    });
  }

  /** Take a person's access away (owner only). The owner can't be removed. */
  async removeMember(slug: string, pid: string): Promise<void> {
    await this.http.request<unknown>(`${BASE}/${seg(slug)}/members/${seg(pid)}`, { method: "DELETE", tenant: null });
  }

  /** Let a partner service act in this business, e.g. `voice_gateway` (owner only). */
  grantPartner(slug: string, partner: string): Promise<TenantMember> {
    return this.http.request<TenantMember>(`${BASE}/${seg(slug)}/partners/${seg(partner)}`, {
      method: "PUT",
      tenant: null,
    });
  }

  /** Take a partner service's access away (owner only). */
  async revokePartner(slug: string, partner: string): Promise<void> {
    await this.http.request<unknown>(`${BASE}/${seg(slug)}/partners/${seg(partner)}`, { method: "DELETE", tenant: null });
  }
}
