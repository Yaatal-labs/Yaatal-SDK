// Multi-tenancy against a real Engine. Skipped unless YAATAL_TEST_ENGINE_URL points at a scratch
// Engine (never production: it registers users and creates a business). The Engine may run with
// ENGINE_TENANCY on or off; the test checks the matching behaviour. Set
// YAATAL_TEST_VOICE_TOKEN to the Engine's VOICE_GATEWAY_SERVICE_TOKEN to cover the voice gateway.
//   YAATAL_TEST_ENGINE_URL=http://127.0.0.1:8080 YAATAL_TEST_VOICE_TOKEN=... node --test test/tenancy-live.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { createYaatalClient, tenantRefusal, YaatalApiError } from "../dist/index.js";
import { createVoiceGatewayClient } from "../dist/server.js";

const ENGINE = process.env.YAATAL_TEST_ENGINE_URL;
const VOICE = process.env.YAATAL_TEST_VOICE_TOKEN;
const skip = !ENGINE && "YAATAL_TEST_ENGINE_URL not set";

async function signUp(label) {
  const client = createYaatalClient({ baseUrl: ENGINE });
  const email = `${label}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}@sdk.test`;
  await client.auth.register({ email, password: "12341234", name: label });
  const login = await client.auth.login({ email, password: "12341234" });
  client.setToken(login.token);
  return { client, pid: login.pid };
}

async function refusal(promise) {
  try {
    await promise;
  } catch (error) {
    return tenantRefusal(error) ?? (error instanceof YaatalApiError ? error.status : error);
  }
  return "ok";
}

test("a business: owner, staff, proposals, partner grant (Engine with or without ENGINE_TENANCY)", { skip }, async () => {
  const owner = await signUp("owner");
  const staff = await signUp("staff");
  const outsider = await signUp("outsider");
  const product = await owner.client.products.create({ name: "Bissap 1L", price_cents: 1500, stock: 10, category: "boissons" });

  if (!(await owner.client.tenants.available())) {
    // Switch off: the header is ignored and everyone acts in their own business.
    const asSent = await owner.client.withTenant("whatever").merchant.products();
    assert.ok(asSent.products.some(p => p.id === product.id));
    assert.equal(await refusal(owner.client.tenants.list()), 404);
    return;
  }

  const slug = `sdk-${Date.now().toString(36)}`;
  const created = await owner.client.tenants.create({ slug, name: "SDK test shop" });
  assert.equal(created.role, "owner");

  const staffHere = staff.client.withTenant(slug);
  assert.equal(await refusal(staffHere.merchant.products()), "tenant access denied");
  assert.equal(await refusal(outsider.client.withTenant("no-such-shop").merchant.brief()), "tenant access denied");

  await owner.client.tenants.addMember(slug, staff.pid);
  const mine = await staff.client.tenants.list();
  assert.deepEqual(mine.map(t => [t.slug, t.role]), [[slug, "staff"]]);
  assert.equal(await refusal(staff.client.tenants.members(slug)), "owner only");

  const seen = await staffHere.merchant.products();
  assert.ok(seen.products.some(p => p.id === product.id));
  await staffHere.merchant.brief();

  const proposal = await staffHere.merchant.propose("produit.prix", { product_id: product.id, prix_fcfa: 1200 });
  assert.equal(proposal.status, "Proposed");
  assert.equal(await refusal(staffHere.merchant.confirm(proposal.id, "screen")), "owner approval required");
  const confirmed = await owner.client.merchant.confirm(proposal.id, "screen");
  assert.equal(confirmed.status, "Confirmed");

  if (VOICE) {
    const voice = tenant => createVoiceGatewayClient({ baseUrl: ENGINE, token: VOICE, actAs: owner.pid, ...(tenant ? { tenant } : {}) });
    assert.equal(await refusal(voice().merchant.products()), "tenant required");
    assert.equal(await refusal(voice(slug).merchant.products()), "tenant access denied");
    await owner.client.tenants.grantPartner(slug, "voice_gateway");
    assert.ok((await voice(slug).merchant.products()).products.some(p => p.id === product.id));
    await owner.client.tenants.revokePartner(slug, "voice_gateway");
    assert.equal(await refusal(voice(slug).merchant.products()), "tenant access denied");
  }

  await owner.client.tenants.removeMember(slug, staff.pid);
  assert.equal(await refusal(staffHere.merchant.products()), "tenant access denied");
});
