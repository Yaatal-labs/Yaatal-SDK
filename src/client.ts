import { AiClient } from "./ai.js";
import { AuthClient } from "./auth.js";
import { AnalyticsClient } from "./analytics.js";
import { BoboClient } from "./bobo.js";
import { CatalogClient } from "./catalog.js";
import { CommerceClient, SheetClient } from "./commerce.js";
import { DeliveryClient } from "./delivery.js";
import { LiveSessionsClient } from "./live-sessions.js";
import { getEngineApiUrl, type EngineRuntimeEnv } from "./env.js";
import { HarnessClient } from "./harness.js";
import { EngineHttpClient, type FetchLike } from "./http.js";
import { KairmelClient, type KairmelClientOptions } from "./inference.js";
import { LiveKitClient } from "./livekit.js";
import { MerchantClient } from "./merchant.js";
import { NotificationsClient } from "./notifications.js";
import { OrdersClient } from "./orders.js";
import { ProductsClient } from "./products.js";
import { SearchClient } from "./search.js";
import { SocialClient } from "./social.js";
import { TenantsClient } from "./tenants.js";
import { VoiceClient } from "./voice.js";

export interface YaatalClientOptions {
  baseUrl?: string;
  token?: string;
  fetch?: FetchLike;
  headers?: HeadersInit;
  env?: EngineRuntimeEnv;
  /**
   * The business (tenant slug) every call acts in, sent as `X-Yaatal-Tenant`. Leave unset to act in
   * the signed-in user's own business, which is all an Engine without ENGINE_TENANCY knows.
   */
  tenant?: string;
  /**
   * The Kairmel API (OpenAI-compatible, billed in XOF). When set, `client.inference` is available.
   * It is a separate service with its own key; see `createKairmelClient`.
   */
  inference?: KairmelClientOptions;
}

export class YaatalClient {
  readonly ai: AiClient;
  readonly analytics: AnalyticsClient;
  readonly auth: AuthClient;
  /**
   * @deprecated The BOBO bridge retires with the Sheet. Use `client.commerce` and `client.sheet`
   * (Commerce Sheet) for new work.
   */
  readonly bobo: BoboClient;
  readonly catalog: CatalogClient;
  readonly commerce: CommerceClient;
  readonly delivery: DeliveryClient;
  readonly harness: HarnessClient;
  readonly inference: KairmelClient | undefined;
  readonly livekit: LiveKitClient;
  readonly liveSessions: LiveSessionsClient;
  readonly merchant: MerchantClient;
  readonly notifications: NotificationsClient;
  readonly products: ProductsClient;
  /**
   * @deprecated Retires with the Sheet. Use `client.commerce` (`conversions`, `deliveries`) for
   * seller-side orders.
   */
  readonly orders: OrdersClient;
  readonly search: SearchClient;
  readonly sheet: SheetClient;
  readonly social: SocialClient;
  /** Businesses and who may act in them (Engine ENGINE_TENANCY). */
  readonly tenants: TenantsClient;
  readonly voice: VoiceClient;

  private readonly http: EngineHttpClient;
  private readonly options: YaatalClientOptions;

  constructor(options: YaatalClientOptions = {}) {
    this.options = options;
    const httpOptions = {
      baseUrl: options.baseUrl ?? getEngineApiUrl(options.env),
    };

    this.http = new EngineHttpClient({
      ...httpOptions,
      ...(options.token === undefined ? {} : { token: options.token }),
      ...(options.fetch === undefined ? {} : { fetch: options.fetch }),
      ...(options.headers === undefined ? {} : { headers: options.headers }),
      ...(options.tenant === undefined ? {} : { tenant: options.tenant }),
    });

    this.ai = new AiClient(this.http);
    this.analytics = new AnalyticsClient(this.http);
    this.auth = new AuthClient(this.http);
    this.bobo = new BoboClient(this.http);
    this.catalog = new CatalogClient(this.http);
    this.commerce = new CommerceClient(this.http);
    this.delivery = new DeliveryClient(this.http);
    this.harness = new HarnessClient(this.http);
    this.inference = options.inference
      ? new KairmelClient({
          ...options.inference,
          ...(options.inference.fetch === undefined && options.fetch !== undefined ? { fetch: options.fetch } : {}),
        })
      : undefined;
    this.livekit = new LiveKitClient(this.http);
    this.liveSessions = new LiveSessionsClient(this.http);
    this.merchant = new MerchantClient(this.http);
    this.notifications = new NotificationsClient(this.http);
    this.products = new ProductsClient(this.http);
    this.orders = new OrdersClient(this.http);
    this.search = new SearchClient(this.http);
    this.sheet = new SheetClient(this.http);
    this.social = new SocialClient(this.http);
    this.tenants = new TenantsClient(this.http);
    this.voice = new VoiceClient(this.http);
  }

  setToken(token: string): void {
    this.http.setToken(token);
  }

  clearToken(): void {
    this.http.clearToken();
  }

  /** Act in this business (tenant slug) from now on; `undefined` goes back to the user's own. */
  setTenant(tenant: string | undefined): void {
    this.http.setTenant(tenant);
  }

  /** The business this client acts in, if one is set. */
  currentTenant(): string | undefined {
    return this.http.currentTenant();
  }

  /**
   * A separate client for one business, with the same Engine, token and options. Servers that act
   * for several businesses use this per request, so two businesses never share a mutable setting.
   */
  withTenant(tenant: string | undefined): YaatalClient {
    const token = this.http.currentToken();
    const { tenant: _previous, token: _initialToken, ...rest } = this.options;
    return new YaatalClient({
      ...rest,
      ...(token === undefined ? {} : { token }),
      ...(tenant === undefined ? {} : { tenant }),
    });
  }
}

export function createYaatalClient(
  options: YaatalClientOptions = {},
): YaatalClient {
  return new YaatalClient(options);
}
