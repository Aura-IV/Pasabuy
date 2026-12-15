# PB-04 verification

Status (2026-12-14): design and local verification ready for review. Complete PRD v1.1 reconciliation and team sign-off are pending.

## Repository audit

Fetched origin and inspected advertised branch heads. The checkout started clean on `main`. The existing remote `r1xcz` pointed at the same commit, `d302251`, with zero commits on either side of the comparison to `origin/main`. Created its local tracking branch. The remote advertised `main`, `r1xcz` and `rydev`. The remote had no `staging` branch. The requester approved `main` as the PR base for PB-04 only.

[PB-04](https://github.com/Aura-IV/Pasabuy/issues/4) is open and assigned to `rickysanglay`. [PR #14](https://github.com/Aura-IV/Pasabuy/pull/14) merged `rydev` into `main` at the baseline; its merge message uses a separate sequence. Its open items include a missing dev branch, a placeholder users table and no auth/seed implementation. Those are recorded statements from the PR, not a live Neon inventory. Reviewed README, AGENTS, package/lockfiles, CI, Drizzle configuration and pool client, the SQL migration with its journal and snapshot, and the environment template. PRD v1.1 and separate planning/architecture documents were not present in the audited checkout or linked issue materials.

| Issue(s)                                                                                                                                                         | Finding and dependency                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [PB-01](https://github.com/Aura-IV/Pasabuy/issues/1)                                                                                                             | Scaffold and CI exist. CI targets main and there is no tracked feature issue template.                                                                                                                                                                                                                                                                       |
| [PB-02](https://github.com/Aura-IV/Pasabuy/issues/2), [PB-03](https://github.com/Aura-IV/Pasabuy/issues/3)                                                       | Neon and migration setup are documented. The runtime uses a node-postgres pool with maximum five connections and Drizzle reads the local env, preferring the direct URL for migrations. Migration 0000 defines UUID users with unique email and nullable name. PB-03 owner `RuselleDaanoy` needs to confirm actual application history and dev connectivity. |
| [PB-05](https://github.com/Aura-IV/Pasabuy/issues/5), [PB-09](https://github.com/Aura-IV/Pasabuy/issues/9)                                                       | Screen designs and role-aware shell are dependent consumer work. There are no tracked wireframes.                                                                                                                                                                                                                                                            |
| [PB-06](https://github.com/Aura-IV/Pasabuy/issues/6), [PB-07](https://github.com/Aura-IV/Pasabuy/issues/7), [PB-08](https://github.com/Aura-IV/Pasabuy/issues/8) | Auth provider sign-off remains open. Better Auth, password reset and RBAC implementation are absent from the baseline.                                                                                                                                                                                                                                       |
| [PB-10](https://github.com/Aura-IV/Pasabuy/issues/10), [PB-11](https://github.com/Aura-IV/Pasabuy/issues/11)                                                     | Profile/address ownership, private storage choice and signed evidence access are future integrations.                                                                                                                                                                                                                                                        |
| [PB-12](https://github.com/Aura-IV/Pasabuy/issues/12), [PB-13](https://github.com/Aura-IV/Pasabuy/issues/13)                                                     | Test harness and synthetic idempotent seeding are absent from the baseline.                                                                                                                                                                                                                                                                                  |

Reviewed [GitHub issues 1–13](https://github.com/Aura-IV/Pasabuy/issues) individually. The API returned all as open. The branch workflow in PB-01 and the rydev guidance in AGENTS differ from the stated permanent `r1xcz` workflow for this task. The [decision record](DESIGN_DECISIONS.md) captures the international vs domestic scope conflict and open decisions.

## Acceptance criteria

| Criterion                                                         | Status                                                                 | Evidence                                                                                                                                                                                                      |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ERD covers all PRD v1.1 entities                                  | Brief and listed issue entities covered. Full PRD coverage unverified. | [ERD](ERD.md) has 29 entities and 55 FK relationships. Reconcile with authoritative PRD.                                                                                                                      |
| Primary keys, foreign keys, unique constraints and checks defined | Design verified in isolation                                           | [Dictionary](DATA_DICTIONARY.md) and [transaction rules](CONSTRAINTS_AND_INDEXES.md). Embedded PostgreSQL accepted the draft keys and checks.                                                                 |
| Indexes identified for search, filtering and FK lookup            | Design verified in isolation                                           | [Index definitions](CONSTRAINTS_AND_INDEXES.md). Draft DDL created 105 indexes including PK/UNIQUE backing indexes. Production query plans remain future work.                                                |
| ERD reviewed and approved by team                                 | Pending                                                                | Team review and sign-off required.                                                                                                                                                                            |
| Drizzle schema types compile when translated                      | Passed in isolation                                                    | A temporary schema for the proposed tables, constraints and indexes compiled using Drizzle ORM 0.45.4 and TypeScript 5.9.3. The exact PB-06 adapter contract still requires generation and integration tests. |

## Verification evidence

- GitHub API issue and PR reads, `git fetch origin`, `git ls-remote --heads origin`, branch/status and commit comparison confirmed the baseline and staging blocker.
- `npm ci --no-audit --no-fund` initially ran out of local disk space. After recovering space from the incomplete install, retry installed 554 packages. Installed versions include Next.js 16.5.1, Drizzle ORM 0.45.4, Drizzle Kit 0.31.11, pg 8.23.1, TypeScript 5.9.3 and Prettier 3.10.3. npm emitted existing ESLint peer compatibility warnings.
- `npm run lint`, `npm run typecheck`, `npm run build` and `npm run format:check` passed. The production build generated both static routes.
- Mermaid's parser accepted the ER diagram. Compared tables and columns across the ERD, dictionary and draft SQL, and reconciled the FK edge count with the SQL catalog. Reviewed relationship optionality, nullable alternatives and unique-FK cardinality. The figures are 29 tables, 267 columns and 55 FK edges.
- `tsc --strict --skipLibCheck --target es2022 --module nodenext --noEmit` passed on the isolated Drizzle translation. A separate SQL translation installed in an ephemeral embedded PostgreSQL 19.0 instance. Seven negative checks passed for capacity, open-cart uniqueness, FK ownership reference existence, private evidence attachment, order totals, single cart conversion and duplicate transfer submission.
- `git diff --check` and `git diff --cached --check` passed. Reviewed the staged scope and scanned it for credentials; only the seven PB-04 Markdown deliverables are staged.
- Live Neon 18 behavior, migration compatibility, Better Auth adapter integration, concurrency tests, real query plans and object-storage behavior remain implementation validation tasks. The local SQL smoke test establishes DDL and sampled constraint behavior. No migrations were applied to any shared database.

## Review checklist

- [ ] Attach PRD v1.1 and reconcile every entity and the geographic scope.
- [ ] Confirm one-shopper checkout, capacity definition, payment/approval timelines, refund authority and dispute policy.
- [ ] Confirm auth provider and adapter shape, PB-03 contract and placeholder migration history.
- [ ] Approve evidence storage, access and deletion, administrative review, and free-tier environment layout.
- [ ] Approve ERD, constraints, state transitions and key indexes.
- [ ] Verify CI runs on the PB-04 PR. Provision `staging` for future integration PRs.

## Proposed Git handoff

Commit: `docs: design database ERD and integrity constraints [PB-04]`

PR title: `docs: complete database ERD design [PB-04]`

Base: `main`. Compare: `r1xcz`. This exception applies only to PB-04.

**Proposed PR description**

> ## Summary
>
> Proposes the database architecture for Pasabuy’s MVP. The ERD covers 29 tables for authentication, marketplace, checkout, payments, fulfillment, and administration. The design assumes domestic Philippine transactions.
>
> ## Changes Included
>
> - **ERD and Data Dictionary:** Document tables, relationships, column types, keys, constraints, and retention rules.
> - **Integrity and State Transitions:** Define indexes and transaction safeguards for checkout, campaign capacity, payment verification, and refunds.
> - **Implementation Plan:** Document migration order, shared table ownership, and dependencies. The runtime schema and existing migration are unchanged.
>
> ## Open Items
>
> - Reconcile the design with PRD v1.1 and confirm domestic scope.
> - Confirm the Better Auth configuration and placeholder migration history.
> - Obtain team review and approval.
>
> ## Checklist
>
> - [x] Mermaid ERD parsed successfully
> - [x] Isolated Drizzle schema compiled
> - [x] PostgreSQL DDL and seven constraint smoke tests passed
> - [x] Lint, formatting, typecheck, build, and Git diff checks passed
> - [ ] PRD v1.1 coverage confirmed
> - [ ] Team reviewed and approved the design
>
> Refs #4
