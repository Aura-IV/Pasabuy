# Using PB-08 authorization

Create an authorization instance inside the server boundary with a provider-backed `ReadVerifiedSession` and a trusted repository. The reader returns only verified user ID and expiry, or null. Resolve current profile and effective approval from the database. Construct the instance per request or use dependencies that resolve the current request on every invocation.

- `requireAuthentication` establishes identity only. Use `requireActiveAccount` for eligibility and `requireRole` for role-level page entry. Use `requirePermission` for protected resource operations. Its resolver must load the requested record and its authorized relationships; it may return null when a lifecycle or visibility requirement fails.
- Wrap route handlers with `withApiAuthorization` when they serve protected data. Authorization runs before business logic. Private no-store applies to both ordinary and CDN-specific cache headers. Verify deployment configuration does not cache protected paths. The guard never trusts raw identity or role headers. Client identifiers are selectors for scoped server lookups. [Vercel cache header precedence](https://vercel.com/docs/caching/cache-control-headers)
- Wrap direct Server Action entry points with `withActionAuthorization`. It returns a typed failure before calling the mutation. Check origin and request authenticity at the mutation boundary and validate business input independently. Sensitive writes require a guard bound to the same database transaction as the write. Keep mutation-domain errors separate from authorization errors.
- For protected pages, call `authorizePage` at the leaf with its registered application pathname. Handle 401 with a fixed `/login` redirect and 403 with an access-denied response. Use a generic temporary-error UI for a 503. Do not render protected content or start resource reads until the guard passes.

| Status | Meaning                                                                                   |
| ------ | ----------------------------------------------------------------------------------------- |
| 401    | Missing, invalid, expired or revoked authentication                                       |
| 403    | Authenticated identity lacks current eligibility, role or protected route registration    |
| 404    | Missing resource or resource outside the actor's ownership, assignment, or explicit scope |
| 503    | Authorization infrastructure could not establish access                                   |

## PB-11 integration

Use `getAuthenticatedIdentity` as the model for PB-11's identity reader. The evidence repository separately loads fresh actor state and participant ownership through the parent chain. Call `toPrivateFileAccess(userId, actor, scope)` with PB-11's verified requester ID, a fresh issued actor and the authoritative snapshot of writable state and effective evidence-specific grants. A forged actor or identity mismatch yields null; infrastructure failures propagate. Resolve the bridge for each request and recreate it in PB-11's attachment transaction under the relevant locks. Keep PB-11's own association, purge, ownership, signing, and lifecycle rules in force.

Run `npm test -- tests/unit/authorization` for the isolated fixture suite. Normal tests need no Neon, Better Auth or R2 credentials. After PB-06 and approved isolated profile migrations are available, add integration coverage for real signup defaults, invalid/expired/revoked provider sessions, account changes during writes, protected leaf navigation, and direct Route Handler and Server Action calls. Test a private route outside the production deployment before rollout.
