# Design decisions

## Product and boundaries

Use PHP centavos for Philippine domestic checkout. The current AGENTS.md describes a purchase abroad and shipping to the customer, while the PB-04 brief proposes Philippine domestic transactions. GitHub issues identify PRD v1.1 but the audited checkout and public issue materials did not include it. Domestic scope and complete PRD coverage remain provisional.

A cart belongs to one customer and one campaign. One order has one shopper, one fulfillment method and one original commercial snapshot. Each custom request has one item specification and a sequence of quote revisions; acceptance converts at most one revision. A campaign has one scheduled purchase, one cutoff and a unit-based capacity. Multiple purchase runs can be represented as separate campaigns pending product confirmation. An order has one fulfillment record covering courier, pickup or meetup. Direct payments and refunds happen outside Pasabuy. There is no platform settlement or commission ledger. Service fees are copied from campaign or quotation into orders.

Each user has one application role. Shoppers and administrators do not inherit customer capabilities by default. The profile row stores role and status, while Better Auth authenticates identities. Only the protected admin service updates role or approval. Approval review captures reviewer, time and reason, and writes an audit event. A new application can follow denial or revocation. Identity documents are outside the baseline pending an explicit policy.

## Authentication compatibility

Use opaque text IDs for Better Auth users, sessions, accounts and verifications. Business entities use bigint identities. Proposed physical snake_case names map to core logical models `user`, `session`, `account` and `verification`, with camelCase properties in the Drizzle schema and explicit model/field mapping wherever required by the pinned adapter. Pass the auth schema explicitly and use provider `pg`. Configure an adapter ID generator that emits strings for the text columns. Generate the real schema with PB-06's exact version, configured providers and plugins and reconcile every field, default, nullability and adapter lookup before PB-03 generates migrations. Confirm provider/account uniqueness and timestamp writes with integration tests. The proposed core models exclude optional plugins. PB-06 still owns Better Auth versus Neon Auth sign-off. See [Better Auth database models](https://better-auth.com/docs/concepts/database) and the [Drizzle adapter](https://better-auth.com/docs/adapters/drizzle).

The existing `users` table is UUID-based, has nullable name and lacks email verification and update fields. PB-03 owns its migration history. Investigate its actual deployment and data state before choosing a compatible rename, additive migration or parallel identity relation. The proposed dictionary's `users` name is reserved for the eventual auth relation pending that decision. Keep migration 0000 and its journal in place.

## Privacy and authorization

Derive actor ID on the server from a validated session. Check active status on each sensitive read or write and enforce current role, shopper approval and object ownership in the service that accesses the row. Check both authentication and resource scope at App Router/server action boundaries. Middleware may filter navigation; each protected query or mutation still checks ownership. Public marketplace projections expose only active offers and approved shopper display data. Customers see their own orders and claims, shoppers see orders assigned to them, and admin access is purpose-limited and audited. Protect refund, financial evidence, admin role changes and file URLs with fresh authorization.

Use separate roles for migration ownership, auth persistence, sensitive commerce writes and read projections where the provider permits. Keep the pool server-only. Avoid session-state identity in pooled PostgreSQL connections. Consider RLS after the team has a tested transaction-local actor context and tenant policies, while membership and ownership predicates remain mandatory. Separate local/dev, preview/staging and production by credentials, databases or approved Neon branches, and bucket namespace; production PII never seeds previews. Configure secret values via the runtime environment.

Keep provider credentials and tokens server-only, apply provider token encryption when OAuth is enabled, and avoid logging cookies, documents or signed URLs. Require uncached account-state verification for privileged actions. Suspend under the profile lock and revoke database sessions; prevent issuance for inactive profiles. Fail closed during session cleanup or provider errors through account-status checks. Verify the pinned adapter's cache behavior and disable stale authorization paths.

Use PB-11 private object storage for transfer proof and receipts. Scope upload, attach and signed reads to the evidence owner or authorized reviewer, use short expiries and opaque keys, enforce allowed MIME and size with byte inspection, and prohibit public links. Keep file bytes outside Postgres. Rotate fingerprint secrets through a controlled backfill/dual-lookup migration so old transfers still deduplicate. Protect normalizations against ambiguity between payment methods, destinations and references.

## Retention, normalization and capacity

Preserve amounts, decision facts, lifecycle events and linkage for financial reconciliation. Redact eligible personal fields without rewriting amounts or histories. Hold evidence for open disputes, refunds and formal holds. Proposed operational targets for team review are daily pruning of expired sessions/challenges, abandoned carts after 30 days, read notifications after 90 days, and a review at 90 days after final fulfillment for eligible address or proof minimization. Configure retention for active disputes, financial records and backups only after team policy and applicable obligations are confirmed. Purge soft references, addresses, tokens, keys and objects consistently across storage and backups according to policy. Tombstone referenced identities and selectively remove PII before considering identity deletion. Log audit action, actor, stable target and safe codes; allowlist every JSON field and keep raw references, PII and secrets out of it.

Normalize reusable catalog, owned addresses, quotes and transactions. Deliberate copies are order pricing and delivery snapshots, current state alongside history, and campaign allocated units for throughput. The product reference preserves lineage while the immutable name and price preserve historical reporting. One event log is sufficient for admin and financial actions. Verification rows carry the authoritative payment decision and audit rows capture context. Use CHECK-backed text states for incremental changes. Use a small pool, keyset pagination, selective indexes, batched cleanup and no heavyweight background tooling. Confirm Neon branch, storage and compute quotas with PB-02 before rollout.

## Team decisions

- Provide PRD v1.1 and confirm domestic scope, role exclusivity, shopping geography and PHP-only settlement.
- Confirm single-shopper checkout, campaign capacity units and schedules, reservation deadlines, and customer cancellation/refund rules.
- Confirm purchase-change and top-up policy, which operator verifies and settles funds, and the review process for late or ambiguous transfers.
- Confirm Better Auth vs Neon Auth, approved plugins, placeholder migration ownership and deployment history.
- Approve private storage provider, retention and redaction periods, dispute/hold responsibility, review evidence fields and free-tier environment layout.
- Supply the staging branch and confirm CI coverage and one migration integrator before implementation.
