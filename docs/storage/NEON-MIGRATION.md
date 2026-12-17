# PB-11 Neon Object Storage migration

## Infrastructure and live verification

The Neon CLI OAuth profile could read the Aura organization and the `pasabuy-ecom` project (`steep-field-38681899`). The target was the `production` branch (`br-shiny-bar-bi88xfe3`) in `aws-ap-southeast-1`. The organization is on the Free plan. The bucket list was empty before provisioning. The dry run listed only the addition of `uploads`, and the apply and subsequent bucket list confirmed private access. The application was not deployed. No database migration, auth service change, or plan upgrade was performed.

The Files SDK 3.2.2 smoke ran outside the repository with Node 22 and npm 10, using the Neon adapter and S3 SDK 3.1190.0. Storage credentials were read from an isolated local file and never logged. Each run wrote only its own generated synthetic key.

| Check                     | Observed result                                                                                 |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| Upload and list           | Uploaded 52 bytes and found exactly one key under its unique prefix                             |
| Authenticated download    | Downloaded bytes matched the source exactly                                                     |
| Anonymous GET             | HTTP 403 for the object that the authenticated list confirmed                                   |
| Presigned GET             | HTTP 200 and matching bytes with a 60-second signature                                          |
| Conditional duplicate PUT | HTTP 412 for `If-None-Match: *`, with original bytes unchanged                                  |
| Cleanup                   | Deleted the synthetic key, confirmed it no longer existed, and obtained an empty prefix listing |

A second run used the application SDK settings to create a new key with a conditional PUT. It returned HTTP 200. The duplicate returned HTTP 412 and preserved the original bytes. The signed response also returned the stored attachment disposition and private no-store headers. The second key was removed and verified absent.

Synthetic content was `Pasabuy Neon Object Storage verification successful.`

## Reproducing the bucket policy

Use Neon CLI 9.19.3 in a separate scratch directory. Initialize the existing project with `neon init -y --no-agent-setup --project-id steep-field-38681899 --branch production --services postgres,object-storage`. Confirm the generated `neon.ts` declares `uploads: { access: "private" }`; use `neon config add bucket uploads` only if the policy lacks it. Review `neon config plan --project-id steep-field-38681899 --branch production`. Apply only an approved bucket-only plan using `neon deploy --project-id steep-field-38681899 --branch production --no-env-pull`. Verify the resulting access level with `neon buckets list` for the same project and branch. Keep the generated link, environment, and authentication files outside the application repository.

## Application design and security review

`createPrivateObjectStorage` supplies the Neon adapter for future PB-11 service wiring. The existing AWS S3 SDK provides explicit path-style addressing, conditional PUT, fixed content disposition, private no-store metadata, the existing write marker, and 60-second signed downloads. The shared S3 transport retains the R2 adapter's conflict handling. The application lockfile requires no Files SDK addition.

Configuration fails closed on missing credentials or an invalid storage origin. The HTTPS origin is restricted to Neon branch storage hosts before any credentials are used. The adapters reject arbitrary object keys, send no public ACL, and return sanitized errors. The PB-08 bridge, PB-11 authorization and image validation, and the PB-04 metadata contract remain in place. Live verification exercised storage access only. There is no public evidence route or authoritative private-file persistence in the current application.

Use branch-scoped storage credentials with only the required read and write scopes. A Neon storage credential applies to the branch, so use an isolated branch or project where stronger separation is needed. Preview branches may inherit storage contents. Keep production evidence and credentials out of preview environments. Neon documents that S3 deletion hides the object on the branch and that S3 lifecycle rules are not enforced. Confirm final purge and retention separately before accepting production evidence. [Neon credential scopes](https://neon.com/docs/storage/authentication) · [S3 capabilities](https://neon.com/docs/storage/s3-compatibility)

## Local regression evidence

Node 22.24.0 and npm 10.9.9 passed clean installation, lint, formatting, typecheck, the production build, Drizzle history checks, migration application on disposable PostgreSQL 18, and the Git diff check. Vitest passed 171 tests across 11 files, including 17 new Neon adapter cases and the retained R2 cases. Both Chromium tests passed. The npm audit reported four existing moderate findings in the Drizzle Kit toolchain, with no High or Critical findings. The application dependencies and migration files are unchanged.

## R2 inventory, cutover, and rollback

R2 object and reference counts remain unknown. The reviewed staging code has no runtime `private_files` table, and that finding does not establish the state of deployed systems. No R2 objects, credentials, or settings were changed.

1. Obtain read-only source access and inventory R2 keys and every deployed metadata reference. Record counts, byte lengths, checksums, content types, content disposition, cache policy, and write markers. Reconcile missing and orphaned keys before cutover.
2. With separate approval, copy using original keys and conditional destination writes. Compare SHA-256 over the original and destination bytes and verify metadata. Persist a resumable, protected manifest so retries can distinguish verified copies from conflicts.
3. Pause writes for final reconciliation, verify every reference against Neon, and smoke-test authorization with a disposable identity before deployment. Keep the original R2 objects and credentials during the agreed rollback window.
4. To roll back, pause writes, compare both stores, copy and verify any Neon-only objects back with separate authorization, then switch explicitly to the R2 adapter. The existing schema records object keys without a provider discriminator. A fallback read or blind provider flip could serve the wrong object or lose evidence written since cutover.

The Neon adapter is ready for local review. Application deployment, real-object transfer, reference changes, retention decisions, and R2 retirement require separate approval.
