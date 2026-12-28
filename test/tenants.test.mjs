// Multi-tenancy (Engine ENGINE_TENANCY): the business header, tenant management routes, refusals,
// the merchant proposal routes and the server helpers. Mocked fetch only; see
// tenancy-live.test.mjs for the run against a real Engine.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createYaatalClient,
  tenantRefusal,
  teamRoleFromTenantRole,
  TENANT_HEADER,
  YaatalApiError,
} from "../dist/index.js";
import { createPartnerAuth, createVoiceGatewayClient } from "../dist/server.js";

const ENGINE = "https://engine.test";

function fakeFetch(answer = () => ({})) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const headers = new Headers(init.headers);
    const body = typeof init.body === "string" ? JSON.parse(init.body) : init.body;
    calls.push({ url: String(url), method: init.method ?? "GET", headers, body });
    const result = answer(String(url), init);
    return result instanceof Response ? result : Response.json(result ?? {});
  };
  return { fetch, calls };
}

test("no business set: no X-Yaatal-Tenant header, as before", async () => {
  const { fetch, calls } = fakeFetch(() => ({ products: [] }));
  const client = createYaatalClient({ baseUrl: ENGINE, token: "jwt", fetch });
  await client.merchant.products();
  assert.equal(calls[0].headers.get(TENANT_HEADER), null);
  assert.equal(client.currentTenant(), undefined);
});

test("tenant option, setTenant and back to the user's own", async () => {
  const { fetch, calls } = fakeFetch(() => ({}));
  const client = createYaatalClient({ baseUrl: ENGINE, token: "jwt", fetch, tenant: "awa-couture" });
  await client.merchant.brief();
  client.setTenant("gloop-lab");
  await client.merchant.brief();
  client.setTenant(undefined);
  await client.merchant.brief();
  client.setTenant("");
  await client.merchant.brief();
  assert.deepEqual(calls.map(c => c.headers.get(TENANT_HEADER)), ["awa-couture", "gloop-lab", null, null]);
});

test("withTenant gives an independent client with the same token and options", async () => {
  const { fetch, calls } = fakeFetch(() => ({}));
  const base = createYaatalClient({ baseUrl: ENGINE, fetch, headers: { "X-Trace": "t1" } });
  base.setToken("late-token");
  const a = base.withTenant("shop-a");
  const b = base.withTenant("shop-b");
  await Promise.all([a.merchant.brief(), b.merchant.brief(), base.merchant.brief()]);
  const byTenant = Object.fromEntries(calls.map(c => [c.headers.get(TENANT_HEADER) ?? "none", c]));
  assert.deepEqual(Object.keys(byTenant).sort(), ["none", "shop-a", "shop-b"]);
  for (const call of calls) {
    assert.equal(call.headers.get("Authorization"), "Bearer late-token");
    assert.equal(call.headers.get("X-Trace"), "t1");
  }
  a.setTenant("shop-c");
  assert.equal(b.currentTenant(), "shop-b");
  assert.equal(base.currentTenant(), undefined);
  assert.equal(base.withTenant(undefined).currentTenant(), undefined);
});

test("tenants routes: paths, methods, bodies, and never the business header", async () => {
  const { fetch, calls } = fakeFetch((url, init) => {
    if (url.endsWith("/api/tenants") && (init.method ?? "GET") === "GET") {
      return { tenants: [{ slug: "awa-couture", name: "Awa", role: "owner", paused: false, max_members: 5, created_at: "x" }] };
    }
    if (url.endsWith("/members") && (init.method ?? "GET") === "GET") {
      return { members: [{ principal: "user:p1", role: "owner", created_at: "x" }] };
    }
    return { principal: "user:p2", role: "staff", created_at: "x" };
  });
  const client = createYaatalClient({ baseUrl: ENGINE, token: "jwt", fetch, tenant: "should-not-be-sent" });
  await client.tenants.create({ slug: "awa-couture", name: "Awa Couture" });
  const mine = await client.tenants.list();
  const members = await client.tenants.members("awa-couture");
  await client.tenants.addMember("awa-couture", "p2");
  await client.tenants.removeMember("awa-couture", "p2");
  await client.tenants.grantPartner("awa-couture", "voice_gateway");
  await client.tenants.revokePartner("awa-couture", "voice_gateway");
  assert.equal(mine[0].role, "owner");
  assert.equal(members[0].principal, "user:p1");
  assert.deepEqual(calls.map(c => `${c.method} ${c.url.replace(ENGINE, "")}`), [
    "POST /api/tenants",
    "GET /api/tenants",
    "GET /api/tenants/awa-couture/members",
    "POST /api/tenants/awa-couture/members",
    "DELETE /api/tenants/awa-couture/members/p2",
    "PUT /api/tenants/awa-couture/partners/voice_gateway",
    "DELETE /api/tenants/awa-couture/partners/voice_gateway",
  ]);
  assert.deepEqual(calls[0].body, { slug: "awa-couture", name: "Awa Couture" });
  assert.deepEqual(calls[3].body, { pid: "p2", role: "staff" });
  for (const call of calls) assert.equal(call.headers.get(TENANT_HEADER), null);
});

test("tenants.available: false on 404 (switch off), true on a list, throws otherwise", async () => {
  const off = fakeFetch(() => new Response("", { status: 404 }));
  assert.equal(await createYaatalClient({ baseUrl: ENGINE, token: "jwt", fetch: off.fetch }).tenants.available(), false);
  const on = fakeFetch(() => ({ tenants: [] }));
  assert.equal(await createYaatalClient({ baseUrl: ENGINE, token: "jwt", fetch: on.fetch }).tenants.available(), true);
  const down = fakeFetch(() => new Response("", { status: 401 }));
  await assert.rejects(createYaatalClient({ baseUrl: ENGINE, fetch: down.fetch }).tenants.available(), YaatalApiError);
});

test("tenantRefusal reads the Engine's 403 codes and nothing else", () => {
  for (const code of ["tenant access denied", "tenant paused", "tenant required", "owner approval required", "owner only"]) {
    assert.equal(tenantRefusal(new YaatalApiError(403, { error: code })), code);
  }
  assert.equal(tenantRefusal(new YaatalApiError(403, { error: "merchant required" })), undefined);
  assert.equal(tenantRefusal(new YaatalApiError(409, { error: "tenant paused" })), undefined);
  assert.equal(tenantRefusal(new Error("tenant paused")), undefined);
  assert.equal(tenantRefusal(new YaatalApiError(403, null)), undefined);
});

test("merchant brief, deliveries and proposals hit the Engine routes", async () => {
  const { fetch, calls } = fakeFetch(() => ({ id: "pr1", status: "Proposed" }));
  const m = createYaatalClient({ baseUrl: ENGINE, token: "jwt", fetch, tenant: "awa-couture" }).merchant;
  await m.brief();
  await m.deliveries({ status: "paid", page: 2 });
  await m.propose("produit.prix", { product_id: "p1", prix_fcfa: 9000 });
  await m.proposal("pr 1");
  await m.confirm("pr1", "screen");
  await m.decline("pr1");
  assert.deepEqual(calls.map(c => `${c.method} ${c.url.replace(ENGINE, "")}`), [
    "GET /api/merchant/brief",
    "GET /api/merchant/deliveries?status=paid&page=2",
    "POST /api/merchant/proposals",
    "GET /api/merchant/proposals/pr%201",
    "POST /api/merchant/proposals/pr1/confirm",
    "POST /api/merchant/proposals/pr1/decline",
  ]);
  assert.deepEqual(calls[2].body, { tool: "produit.prix", args: { product_id: "p1", prix_fcfa: 9000 } });
  assert.deepEqual(calls[4].body, { channel: "screen" });
  for (const call of calls) assert.equal(call.headers.get(TENANT_HEADER), "awa-couture");
});

test("voice gateway client sends the service token, act-as and business", async () => {
  const { fetch, calls } = fakeFetch(() => ({ products: [] }));
  const voice = createVoiceGatewayClient({ baseUrl: ENGINE, token: "svc", actAs: "pid-1", tenant: "gloop-lab", fetch });
  await voice.merchant.products();
  assert.equal(calls[0].headers.get("Authorization"), "Bearer svc");
  assert.equal(calls[0].headers.get("X-Yaatal-Act-As"), "pid-1");
  assert.equal(calls[0].headers.get(TENANT_HEADER), "gloop-lab");
  assert.throws(() => createVoiceGatewayClient({ baseUrl: ENGINE, actAs: "pid-1", fetch, env: {} }), /service token/);
  assert.throws(() => createVoiceGatewayClient({ baseUrl: ENGINE, token: "svc", actAs: "", fetch }), /actAs/);
});

test("partnerAuth.asUser can act in a business the user is staff of", async () => {
  const { fetch, calls } = fakeFetch(url => (url.endsWith("/session") ? { token: "staff-jwt", expires_in_seconds: 900 } : {}));
  const auth = createPartnerAuth({ baseUrl: ENGINE, secret: "s3cret", fetch });
  const staff = await auth.asUser("pid-2", "awa-couture");
  await staff.merchant.brief();
  const own = await auth.asUser("pid-2");
  await own.merchant.brief();
  const engineCalls = calls.filter(c => c.url.includes("/api/merchant/"));
  assert.equal(engineCalls[0].headers.get(TENANT_HEADER), "awa-couture");
  assert.equal(engineCalls[1].headers.get(TENANT_HEADER), null);
  assert.equal(calls.find(c => c.url.endsWith("/session")).headers.get(TENANT_HEADER), null);
});

test("Engine roles map onto team roles", () => {
  assert.equal(teamRoleFromTenantRole("owner"), "approver");
  assert.equal(teamRoleFromTenantRole("staff"), "staff");
  assert.equal(teamRoleFromTenantRole("partner"), undefined);
});

test("withTenant after clearToken does not bring the old token back", async () => {
  const { fetch, calls } = fakeFetch(() => ({}));
  const base = createYaatalClient({ baseUrl: ENGINE, token: "first", fetch });
  base.clearToken();
  await base.withTenant("shop-a").merchant.brief();
  assert.equal(calls[0].headers.get("Authorization"), null);
  assert.equal(calls[0].headers.get(TENANT_HEADER), "shop-a");
});

test("the tenant setting is the only source of the business header", async () => {
  const { fetch, calls } = fakeFetch(() => ({}));
  const client = createYaatalClient({
    baseUrl: ENGINE,
    token: "jwt",
    fetch,
    headers: { [TENANT_HEADER]: "stale-shop" },
  });
  await client.merchant.brief();
  client.setTenant("shop-a");
  await client.merchant.brief();
  client.setTenant(undefined);
  await client.merchant.brief();
  assert.deepEqual(calls.map(c => c.headers.get(TENANT_HEADER)), [null, "shop-a", null]);
});
