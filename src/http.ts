export type FetchLike = typeof fetch;

export interface RequestOptions {
  method?: string;
  token?: string;
  /** `false` sends no Authorization header at all, even if the client holds a token (buyer-facing routes). */
  auth?: boolean;
  query?: Record<string, boolean | number | string | null | undefined>;
  body?: unknown;
  /** Sent as-is instead of a JSON body (audio uploads). Set its Content-Type in `headers`. */
  rawBody?: BodyInit;
  headers?: HeadersInit;
  /**
   * The business this one call acts in (`X-Yaatal-Tenant`), overriding the client's. `null` sends
   * none, as the `/api/tenants` routes do.
   */
  tenant?: string | null;
}

/** The header that names the business (tenant) a call acts in, when the Engine runs ENGINE_TENANCY. */
export const TENANT_HEADER = "X-Yaatal-Tenant";

export interface EngineHttpClientOptions {
  baseUrl: string;
  token?: string | undefined;
  fetch?: FetchLike | undefined;
  headers?: HeadersInit | undefined;
  /** The business slug sent as `X-Yaatal-Tenant` on every call. Leave unset for the caller's own. */
  tenant?: string | undefined;
}

export class YaatalApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(`Yaatal Engine request failed with status ${status}`);
    this.name = "YaatalApiError";
    this.status = status;
    this.body = body;
  }
}

export class EngineHttpClient {
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly defaultHeaders: HeadersInit | undefined;
  private token: string | undefined;
  private tenant: string | undefined;

  constructor(options: EngineHttpClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.defaultHeaders = options.headers;
    this.token = options.token;
    this.tenant = options.tenant || undefined;
  }

  /** Act in this business from now on; `undefined` goes back to the caller's own. */
  setTenant(tenant: string | undefined): void {
    this.tenant = tenant || undefined;
  }

  /** The business slug this client sends, if any. */
  currentTenant(): string | undefined {
    return this.tenant;
  }

  /** A copy that acts in another business, sharing everything else. Nothing is shared afterwards. */
  withTenant(tenant: string | undefined): EngineHttpClient {
    return new EngineHttpClient({
      baseUrl: this.baseUrl,
      fetch: this.fetchImpl,
      headers: this.defaultHeaders,
      token: this.token,
      tenant,
    });
  }

  setToken(token: string): void {
    this.token = token;
  }

  clearToken(): void {
    this.token = undefined;
  }

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const url = this.buildUrl(path, options.query);
    const headers = new Headers(this.defaultHeaders);
    mergeHeaders(headers, options.headers);

    if (options.body !== undefined && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const token = options.auth === false ? undefined : (options.token ?? this.token);
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const tenant = options.tenant === undefined ? this.tenant : options.tenant;
    if (tenant) {
      headers.set(TENANT_HEADER, tenant);
    } else {
      headers.delete(TENANT_HEADER);
    }

    const requestInit: RequestInit = {
      method: options.method ?? "GET",
      headers,
    };

    if (options.rawBody !== undefined) {
      requestInit.body = options.rawBody;
    } else if (options.body !== undefined) {
      requestInit.body = JSON.stringify(options.body);
    }

    const response = await this.fetchImpl(url, requestInit);

    if (!response.ok) {
      throw new YaatalApiError(response.status, await readBody(response));
    }

    if (response.status === 204) {
      return undefined as T;
    }

    return (await readBody(response)) as T;
  }

  /** The absolute URL for an Engine path, for links and WebSocket upgrades. */
  url(
    path: string,
    query?: Record<string, boolean | number | string | null | undefined>,
  ): string {
    return this.buildUrl(path, query);
  }

  /** The bearer token set on this client, if any. */
  currentToken(): string | undefined {
    return this.token;
  }

  private buildUrl(
    path: string,
    query?: Record<string, boolean | number | string | null | undefined>,
  ): string {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${normalizedPath}`);

    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }

    return url.toString();
  }
}

function mergeHeaders(target: Headers, source?: HeadersInit): void {
  if (!source) {
    return;
  }

  new Headers(source).forEach((value, key) => target.set(key, value));
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return undefined;
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
