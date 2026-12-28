# Changelog / Journal Des Changements

All notable SDK changes should be recorded here.

Les changements importants du SDK doivent etre notes ici.

## Unreleased

### Added / Ajouts

- Multi-tenancy (Engine `ENGINE_TENANCY`, Engine a90506c): a client can act inside a business with `tenant`,
  `setTenant`, `withTenant(slug)` or a per-call `tenant` (`null` drops it), which sends `X-Yaatal-Tenant`. New
  `client.tenants` (`@yaatal-labs/client/tenants`) for create, list, members, staff and partner grants, with
  `available()` (false when the Engine runs with tenancy off). `tenantRefusal(error)` reads the five 403 codes.
  `client.merchant` gains `brief`, `deliveries`, `propose`, `proposal`, `confirm`, `decline`. Server-only:
  `asUser(pid, tenant)` and `createVoiceGatewayClient` (voice service token, act-as and business).
  `teamRoleFromTenantRole` maps owner/staff to the shared team roles. With no business set, every call is unchanged.
  Browser apps: the Engine's CORS list does not allow `X-Yaatal-Tenant` yet, so use the header from servers only.
  Multi-entreprise : un client peut agir dans une entreprise (`tenant`, `setTenant`, `withTenant`, ou par appel),
  ce qui envoie `X-Yaatal-Tenant`. Nouveau `client.tenants` pour créer, lister, gérer le personnel et les partenaires.
  `tenantRefusal` lit les refus 403. Nouvelles méthodes marchand : brief, livraisons, propositions, confirmation, refus.
  Côté serveur seulement : `asUser(pid, tenant)` et `createVoiceGatewayClient`. Sans entreprise choisie, rien ne change.
  Navigateur : le CORS de l'Engine n'autorise pas encore `X-Yaatal-Tenant` ; utiliser l'en-tête depuis un serveur.
- Shared contract types (`@yaatal-labs/client/contracts`) for every front on the stack (Boo Teams, gloop-operator,
  welines, YAATAL apps): team members, roles and revocable scope; devices and their owner; episodic, semantic and
  periodic memory; voice profile; business profile and its change ops; owner report. Types only, no Engine routes yet.
  Approvals reuse the Harness proposal flow (`ContractProposal`). Helpers: `inScope`, `canApprove`, `canRemoveMember`
  (never the last approver), `isContractProposal`, `proposalStatus`.
  Types de contrat partagés pour tous les fronts : équipe, rôles et accès révocable ; appareils et leur propriétaire ;
  mémoire épisodique, sémantique et périodique ; profil vocal ; profil d'entreprise et ses changements ; rapport au
  propriétaire. Types seulement. Les validations passent par les propositions Harness existantes.

## 0.3.0-beta.1 - 2026-11-18

### Changed / Changements

- The npm package is now `@yaatal-labs/client` (the `@yaatal` scope is not reachable). `0.2.0-beta.1` was never published.
  Le package npm s'appelle maintenant `@yaatal-labs/client`. `0.2.0-beta.1` n'a jamais été publié.

### Added / Ajouts

- Subpath entry points so an app imports only what it uses: `@yaatal-labs/client/inference`, `/live-sessions`, `/auth`,
  `/commerce`, `/delivery`, `/products`, `/merchant`, `/types`.
  Points d'entrée par module : une app importe seulement ce qu'elle utilise.
- Release workflow: pushing a `v*` tag builds the package on GitHub and attaches the `.tgz` to a GitHub release (no npm
  token needed). Apps install it from the release URL.
  Publication : un tag `v*` construit le paquet sur GitHub et joint le `.tgz` à une release.

- Merchant workspace: `client.merchant.dashboard`, `products` and `orders`, with pagination.
  Espace marchand : tableau de bord et listes paginées de produits et commandes.
- `client.commerce.setPayoutDestination` for the seller's payout mobile number.
  Destination de versement du vendeur via son numéro mobile.
- Live selling: start/end, product pins, public viewer projection, keyword lookup and egress.
  Vente en direct : démarrage/fin, produits épinglés, vue publique, mots-clés et multistream.
- Anonymous LiveKit `viewerToken`; broadcast token requests accept `live_session_id` without `room`.
  Jetons LiveKit anonymes ; demandes broadcast avec `live_session_id`, sans `room`.
- Route smoke coverage and offline mocked checks for the new merchant and live calls.
  Vérifications des routes et tests simulés hors ligne des appels marchands et directs.

### Fixed / Corrections

- Commerce delivery updates accept `shipped` for paid online orders; KYC exposes `payout_mobile`.
  Les livraisons en ligne acceptent `shipped` ; le KYC expose `payout_mobile`.

### Notes

- Egress service schemas are absent from the reference: JSON input pass-through and `unknown` responses.
  Schémas egress absents de la référence : entrée JSON transmise telle quelle et réponses `unknown`.

### Deprecated / Dépréciations

- Engine `VoiceClient` and its methods are scheduled for retirement; app voice uses its own talker.
  `VoiceClient` et ses méthodes vont être retirés ; les apps utilisent leur propre talker.

## 0.2.0-beta.0 - Unreleased

Adds the Engine `main` routes apps and AI agents need next (reviewed against Engine merge #49,
2026-09-11), and a client for the Kairmel API. No existing call changed.

### Added

- `client.auth`: WhatsApp sign-in (`startWhatsApp`, `whatsappStatus`, `verifyWhatsApp`),
  bootstrap grants for embedded surfaces (`startBootstrap`, `redeemBootstrap`), `verifyEmail`.
- `client.ai`: Engine's AI gateway (`chat`, `chatSync`); Engine picks the model.
- `client.voice`: `transcribe` (raw audio body) and `sessionUrl` (WebSocket).
- `client.livekit`: `token` for live rooms.
- `createKairmelClient` / `client.inference`: the Kairmel API, OpenAI-compatible, billed in XOF:
  `models`, `chat`, `chatStream` (SSE, usage included), `balance`.
- Behavioural tests (`npm run test:unit`) against a fake fetch for every new call.
- `client.commerce` (`putOnAir`, `listOnAir`, `takeOffAir`, `conversions`, `deliveries`,
  `updateDelivery`) and `client.sheet` (`get`, `checkout`, never sends a bearer token): the
  Commerce Sheet, with request and response types mirrored from the Engine's Rust structs. All
  amounts are whole FCFA integers (`*_fcfa`).
- `@yaatal/client/server`, a server-only subpath export: `partnerAuth` (`start`, `status`,
  `verify`; header `X-Engine-Auth-Secret`) and `kairmelAdmin` (`upsertAccountByPid`, `createKey`).
  The main entry never imports it; a test walks the main bundle's import graph to prove it.
- `test/engine-routes.test.mjs`: diffs every Engine route the SDK calls against the routes in an
  Engine checkout (`ENGINE_CONTROLLERS_DIR`; skipped when unset).
- `RequestOptions.auth: false` sends a request with no Authorization header.

### Deprecated

- `client.bobo`, `client.orders` and `client.search.orders` retire with the Sheet. Use
  `client.commerce` and `client.sheet`. They still work in this release.

### Fixed

- Builds only read this package's own `@types`, so a stray global `@types/node` can no longer
  change what `src/cli.ts` compiles against.
- `scripts/pispi-smoke.mjs` imports `dist/` through a `file://` URL, so it also runs on Windows.

### Not yet covered

- Payments (`/api/payments/*`), the merchant dashboard, delivery drivers and preferences.
  Webhooks and SMS/USSD stay server-to-server and out of the SDK.

## 0.1.0-beta.0 - Unreleased

### Added

- Initial standalone `@yaatal/client` package.
- Typed clients for auth, products, orders, delivery, search, notifications,
  analytics, and BOBO commerce bridge APIs.
- Offline BCEAO PI-SPI interoperable payment-QR generation (`src/pispi.ts`,
  `yaatal pispi qr` CLI command) over BCEAO's official `@pi-spi/qrcode`
  package; no Engine call required.
- `"pispi"` as a BOBO checkout payment method, with an optional `pispi_alias`
  (the buyer's 36-character PI-SPI payment address). The alias selects the flow:
  omit it for the QR flow (the merchant presents a dynamic QR, the buyer scans),
  supply it to have the Engine send a request-to-pay addressed to that buyer.
- Package smoke tests for contract shape and installability.
- Bilingual GitHub onboarding, UI integration, sandbox, and contribution docs.

### Notes

- V1 targets one configured Engine instance.
- The SDK does not expose `client.ai`.
- The SDK is published to npm/GitHub; it is not deployed as a Railway service.
