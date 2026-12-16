# Private storage setup guide

## Local development

Use the project's Node 22 and npm 10 setup. The normal tests use synthetic images and mocked storage and metadata responses. No R2 account, bucket, database, or secret is required.

```sh
npm ci
npm test -- tests/unit/private-files
npx playwright install chromium
npm run test:e2e
```

## Manual R2 setup after approval

1. Have the team approve R2 checkout, possible overages, file policy, retention policy, and the account owner. A subscription and payment setup can be required even when usage fits the free allowance.
2. Create separate **Standard** buckets for development and production. Use separate credentials for preview or staging if those environments need uploads. Leave the public `r2.dev` URL disabled and attach no public custom domains. Use the default R2 S3 endpoint jurisdiction supported by this adapter. [R2 setup](https://developers.cloudflare.com/r2/get-started/)
3. Create an Object Read & Write credential scoped to one bucket. Prefer an account-owned token for shared deployments. Access keys and signed URLs belong only in authorized server-side configuration and responses. [R2 credentials](https://developers.cloudflare.com/r2/api/tokens/)
4. Use the blank names in `.env.example` in a gitignored local environment file. Only set Vercel secrets after approval. Scope each deployment to its own environment and do not use `NEXT_PUBLIC_` variables.

| Variable               | Purpose                                                 |
| ---------------------- | ------------------------------------------------------- |
| `R2_ACCOUNT_ID`        | Cloudflare account ID used to construct the S3 endpoint |
| `R2_ACCESS_KEY_ID`     | Access-key identifier for this environment's bucket     |
| `R2_SECRET_ACCESS_KEY` | Matching credential secret                              |
| `R2_BUCKET_NAME`       | Private bucket name                                     |

The adapter loads and validates credentials on its first storage call. To rotate, issue a replacement credential scoped to the same bucket, update the server secret store, redeploy the runtime, run the synthetic smoke below, and revoke the old token. Verify the old and new keys never appear in build or access logs. Monitor usage and billing by environment.

## Integration and live smoke checklist

Wire the PB-06 session, PB-08 authorization checks, PB-04 repository and approved reconciliation queue before registering any route. See the [security contract](PRIVATE_FILE_SECURITY.md).

With explicit approval to use a disposable development bucket, use a single generated synthetic image. Capture its key inside the test harness; do not print the signed URL or headers. Verify a direct unsigned GET of the same endpoint and key returns a non-success access response, and the signed GET returns the expected bytes, download disposition and no-store policy. Verify expiration and denial to a second account once authoritative ownership exists. Delete **only the synthetic object** in a cleanup block and confirm it is gone. Keep this smoke outside ordinary CI. No live bucket smoke was run for PB-11.
