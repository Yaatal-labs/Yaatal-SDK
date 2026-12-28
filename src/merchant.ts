import type { EngineHttpClient } from "./http.js";
import type { ListOrdersParams, OrderList } from "./orders.js";
import type { ProductList } from "./products.js";

/** Fields populated by controllers/merchant.rs dashboard. Amounts are cents. */
export interface MerchantDashboard {
  total_revenue_cents: number;
  total_orders: number;
  orders_by_status: Record<string, number>;
}

/** GET /api/merchant/brief: the last 24 hours, numbers only (services/merchant_brief.rs). */
export interface MerchantBrief {
  window_start: string;
  window_end: string;
  active_products: number;
  low_stock_products: number;
  out_of_stock_products: number;
  orders_created: number;
  deliveries_confirmed: number;
}

export interface MerchantDeliveriesParams {
  page?: number;
  per_page?: number;
  /** Fulfilment or payment status, e.g. `paid`, `cod_pending`, `delivered`. */
  status?: string;
  /** RFC 3339; only sales created at or after it. */
  since?: string;
}

/** One sale, from the Commerce Sheet (`receipt`) or a classic order (`order`). Amounts in whole FCFA. */
export interface MerchantSale {
  source: "receipt" | "order";
  id: string;
  /** Set when the sale can be marked delivered with `commande.livree`. */
  delivery_id: string | null;
  status: string;
  payment_status: string;
  total_fcfa: number;
  created_at: string;
  items: { product_id: string; name: string | null; quantity: number }[];
}

export interface MerchantSaleList {
  deliveries: MerchantSale[];
  total: number;
  page: number;
  per_page: number;
}

/** The only changes that can be proposed (controllers/merchant.rs `MerchantAction`). */
export type MerchantProposalTool =
  | "produit.ajouter"
  | "produit.prix"
  | "produit.stock"
  | "commande.livree"
  | "direct.epingler";

export type MerchantProposalStatus = "Proposed" | "Confirmed" | "Failed" | "Declined" | "Expired";

/** A validated change waiting for the owner's yes. It expires after 120 seconds. */
export interface MerchantProposal {
  id: string;
  tool: MerchantProposalTool;
  args: Record<string, unknown>;
  /** What the change will do, in words, for the owner to approve. */
  preview: string;
  status: MerchantProposalStatus;
  channel: string | null;
  via: string | null;
  result: unknown;
  error: string | null;
  created_at: string;
  expires_at: string;
  decided_at: string | null;
}

/** Where the owner said yes. A voice-token call is always recorded as `voice`. */
export type ConfirmationChannel = "voice" | "telegram" | "screen";

/**
 * The signed-in merchant's workspace, or the business set with `tenant` / `withTenant` when the
 * Engine runs ENGINE_TENANCY. Staff read and propose there; only the owner confirms or declines
 * (403 `owner approval required`, see `tenantRefusal`). Pagination defaults to page 1, 20 per page
 * (maximum 100).
 */
export class MerchantClient {
  constructor(private readonly http: EngineHttpClient) {}

  /**
   * The signed-in user's own business only: the Engine reads the dashboard from the token and
   * ignores `tenant`. Staff acting in someone else's business use `brief()` instead.
   */
  dashboard(): Promise<MerchantDashboard> {
    return this.http.request<MerchantDashboard>("/api/merchant/dashboard");
  }

  products(params: ListOrdersParams = {}): Promise<ProductList> {
    return this.http.request<ProductList>("/api/merchant/products", {
      query: { ...params },
    });
  }

  orders(params: ListOrdersParams = {}): Promise<OrderList> {
    return this.http.request<OrderList>("/api/merchant/orders", {
      query: { ...params },
    });
  }

  brief(): Promise<MerchantBrief> {
    return this.http.request<MerchantBrief>("/api/merchant/brief");
  }

  /** Sales from the Commerce Sheet and classic orders, newest first. */
  deliveries(params: MerchantDeliveriesParams = {}): Promise<MerchantSaleList> {
    return this.http.request<MerchantSaleList>("/api/merchant/deliveries", {
      query: { ...params },
    });
  }

  /** Propose a change; nothing happens until the owner confirms it. 422 on bad arguments. */
  propose(tool: MerchantProposalTool, args: Record<string, unknown>): Promise<MerchantProposal> {
    return this.http.request<MerchantProposal>("/api/merchant/proposals", {
      method: "POST",
      body: { tool, args },
    });
  }

  proposal(id: string): Promise<MerchantProposal> {
    return this.http.request<MerchantProposal>(`/api/merchant/proposals/${encodeURIComponent(id)}`);
  }

  /** The owner's yes. 409 when the proposal expired or was declined. */
  confirm(id: string, channel: ConfirmationChannel): Promise<MerchantProposal> {
    return this.http.request<MerchantProposal>(
      `/api/merchant/proposals/${encodeURIComponent(id)}/confirm`,
      { method: "POST", body: { channel } },
    );
  }

  /** The owner's no. 409 when it was already decided or expired. */
  decline(id: string): Promise<MerchantProposal> {
    return this.http.request<MerchantProposal>(
      `/api/merchant/proposals/${encodeURIComponent(id)}/decline`,
      { method: "POST" },
    );
  }
}
