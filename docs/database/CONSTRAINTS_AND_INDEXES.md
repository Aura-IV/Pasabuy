# Constraints, indexes and transaction design

## Database guarantees

The [dictionary](DATA_DICTIONARY.md) defines each table's PKs, FKs, UNIQUE constraints and row-local CHECK expressions. Apply `CHECK (column BETWEEN 0 AND 999999999999)` to every centavo column and `CHECK (column ~ '^[0-9a-f]{64}$')` to every hash or fingerprint column, including the idempotency and correlation keys. Require nonblank public names, slugs and payment methods in server validation. CHECK expressions permit NULL where the dictionary allows it. Optional uniqueness uses PostgreSQL partial unique indexes or ordinary UNIQUE semantics for nullable single columns.

Database FKs ensure referenced records exist. The transactional write layer enforces owner equality across references, role and status eligibility, time-dependent conditions and aggregate balances. Revoke commerce writes from ordinary readers. Give narrow server write paths exclusive ownership of these transitions and set insert-only grants on immutable history tables. For mutable rows containing fixed snapshots, use column-specific update grants where practical. See [PostgreSQL constraints](https://www.postgresql.org/docs/current/ddl-constraints.html) and [partial indexes](https://www.postgresql.org/docs/current/indexes-partial.html).

## Secondary indexes

Each line supplies an index target, with B-tree as the default. UNIQUE means a unique index. Create these in addition to PK/UNIQUE constraint indexes, which already cover their left prefixes.

```text
sessions(user_id)
sessions(expires_at)
accounts(user_id)
verifications(identifier)
verifications(expires_at)
shopper_applications(applicant_id,created_at DESC)
shopper_applications(reviewer_id)
UNIQUE shopper_applications(applicant_id) WHERE status = 'pending'
delivery_addresses(owner_id)
UNIQUE delivery_addresses(owner_id) WHERE is_default
products(shopper_id)
products(category_id,status,id)
products USING gin(to_tsvector('simple'::regconfig,name || ' ' || description)) WHERE status = 'active'
campaigns(shopper_id,status,cutoff_at)
campaigns(status,cutoff_at,id)
campaign_products(product_id)
purchase_requests(customer_id,created_at DESC)
purchase_requests(shopper_id,status,created_at DESC)
UNIQUE quotations(request_id) WHERE status = 'accepted'
quotations(expires_at) WHERE status = 'offered'
carts(customer_id)
carts(campaign_id)
UNIQUE carts(customer_id,campaign_id) WHERE status = 'open'
cart_items(product_id)
orders(customer_id,created_at DESC,id DESC)
orders(shopper_id,status,created_at DESC,id DESC)
orders(campaign_id)
orders(payment_due_at,id) WHERE status = 'awaiting_payment'
order_items(order_id)
order_items(product_id)
order_status_history(order_id,created_at,id)
order_status_history(actor_id)
purchase_changes(order_item_id,created_at DESC)
purchase_changes(shopper_id)
purchase_changes(decided_by)
UNIQUE purchase_changes(order_item_id) WHERE status = 'pending'
payments(submitted_by)
payments(created_at,id) WHERE status = 'submitted'
UNIQUE payments(method,recipient_fingerprint,reference_fingerprint) WHERE status = 'verified'
payment_verifications(reviewer_id)
purchase_receipts(order_id)
purchase_receipts(uploaded_by)
refunds(requested_by)
refunds(approved_by)
refunds(settled_by)
UNIQUE refunds(settlement_fingerprint) WHERE settlement_fingerprint IS NOT NULL
private_files(payment_id)
private_files(receipt_id)
private_files(refund_id)
private_files(uploaded_by)
notifications(recipient_id,created_at DESC,id DESC)
notifications(order_id)
disputes(order_id,created_at DESC)
disputes(opened_by)
disputes(assigned_to,status,created_at)
UNIQUE disputes(order_id) WHERE status IN ('open','investigating')
audit_logs(actor_id,created_at DESC)
audit_logs(order_id,created_at DESC)
audit_logs(payment_id,created_at DESC)
audit_logs(refund_id,created_at DESC)
audit_logs(subject_type,subject_key,created_at DESC)
UNIQUE payments(order_id,method,recipient_fingerprint,reference_fingerprint) WHERE status IN ('submitted','verified')
```

- Marketplace uses the active-product GIN expression with `websearch_to_tsquery('simple', $query)` and an explicit active predicate. Category/status and shopper lookup use B-tree. Campaign listing filters published rows by cutoff with stable ID tie-breaking. Cutoff and payment expiry jobs compare against a time parameter.
- Customer and shopper order lists sort by creation and ID for keyset pagination. Shopper queries with no status can start with the leading shopper key and sort. Payment verifiers filter submitted rows and sort oldest first, joining the attached order for owner scope. Add a shopper-specific queue index only if representative plans justify denormalizing shopper ownership.
- Foreign-key joins and parent reference checks use a leading FK column in an existing or listed index. History, notifications, disputes and audit paginate on parent/subject scope and creation time. The partial indexes enforce uniqueness within the relevant state and keep eligible queues small.
- Use `EXPLAIN (ANALYZE, BUFFERS)` against synthetic staging-sized data before tuning. Avoid low-selectivity standalone state or boolean indexes. Use bounded page sizes and expiry/deletion batches.

## Transaction protocols

Use the existing node-postgres pool with one Drizzle transaction per operation at READ COMMITTED. Acquire relevant profile rows in stable ID order then campaign, cart or request/quote, order, and children in stable ID order. For an existing order, read immutable routing IDs first, take the necessary locks in that order and re-read mutable state. Campaign membership edits also lock the campaign, and catalog edits lock products before changing the fields that checkout reads. Checkout takes referenced product locks in ascending order after the campaign and cart and checks current eligibility and price. Keep transactions short and retry recognized serialization/deadlock errors with bounded backoff and the same idempotency key. Perform uploads, settlement and other external calls outside lock scope.

| Operation                             | Transaction boundary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Authority and campaign publication    | Lock affected profiles, then application or campaign as appropriate. An active admin grants shopper authority only with an approved application. Approval, role change and audit commit together. Require the owner to be an active shopper with a current approval on publication, new purchases, and any ordinary shopper write. Suspension or revocation uses the same profile lock, disables new sessions, deletes existing sessions and prevents new checkout on that shopper's campaigns. Route existing obligations to audited admin workflows.                                                                                                                                                                                                                                                       |
| Address and cart mutations            | Lock the owner profile to serialize default-address swaps, clear previous default before setting the next one, and check owner for every resource. Lock the cart for line edits and verify open status and campaign-product membership.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Campaign checkout                     | Authenticate and scope to cart/customer. Replay matching customer/key plus payload hash, and reject reuse with changed payload. Lock campaign and cart, revalidate current product ownership, publication, quantities, address and price, and use a fresh database clock sample after locks. Atomically increment allocated units only when the campaign is published, current time is before cutoff, and capacity allows. Use bigint arithmetic in the predicate, then write the bounded integer count. Insert order, lines, delivery snapshot, initial history, notification and converted cart in the same commit. A unique cart or request-key conflict rolls back the increment.                                                                                                                        |
| Quote conversion                      | Lock request then quote. Require owner, open request, active assigned shopper, offered quote and fresh time before expiry. Copy quantity and quoted amounts, validate selected address and delivery method, then write order, delivery and history; accept quote, withdraw other offered versions and mark request converted in one commit. Retry returns the existing order only for the same actor and normalized payload.                                                                                                                                                                                                                                                                                                                                                                                 |
| Reservation expiry and release        | Propose payment deadline as the earlier of campaign cutoff and checkout plus configured time; quote orders use a checkout-relative deadline. Under campaign then order locks, cancellation before purchasing releases the original units exactly once and expires unreviewed claims. After purchasing begins, capacity stays consumed. Completion retains consumed units. Jobs can repeat without double release and should reconcile counters against order/history facts.                                                                                                                                                                                                                                                                                                                                  |
| Proof submission and verification     | Bind pending uploads to the authenticated customer and validated private objects. Under order lock, submit one claim per idempotency key and deduplicate the same open transfer reference for the order. Verify only under order then payment lock, with recipient confirmation, accurate transfer amount, record ownership and fresh deadline. Unique verified transfer identity prevents reuse across orders. Mark verification, append decision/audit and move to paid in the same transaction when verified net funds cover the effective total. Rejected and expired claims never add balance. In a race, expiry and verification serialize on the same order lock. Route transfers received too late or in excess to audited admin reconciliation and refund, without reopening or reserving capacity. |
| Prices and substitutions              | Lock order and item; freeze original line, fee and address snapshots. One pending proposal per item; acceptance requires the customer and an unexpired proposal before purchasing that line. An approved proposal supersedes the prior effective line amount. Compute effective total from the latest approved proposal per item and original fees. Positive deltas require verified top-up, negative deltas create a refund request, and any affected purchasing is blocked while approval or top-up is outstanding. Pricing changes record the old and new effective values in the audit event.                                                                                                                                                                                                            |
| Refunds                               | Lock order then source payment. Require verified funds and cap requested plus approved plus settled refunds per payment at its verified amount. Settlement requires approved status, authorized staff/shopper per policy and distinct confirmed external transfer reference. Never blindly repeat an external transfer after a timeout. Refund rows reserve the amount, external payment is reconciled against that row, and settlement and audit commit atomically. Recheck remaining verified funds before allowing any purchase.                                                                                                                                                                                                                                                                          |
| Lifecycle, disputes and notifications | Validate source and destination under the order or relevant aggregate lock. Append order history and redacted audit in the same commit as the change; unique event keys prevent duplicate inbox entries. Use source/status predicates on all conditional mutations. Allow opening a dispute only to an order participant or admin, and enforce one active dispute per order.                                                                                                                                                                                                                                                                                                                                                                                                                                 |

For a top-up after initial payment, derive a separate due time from the approved change decision and the agreed top-up window. Recompute the outstanding difference under the order lock. Verification uses this window, checks the current effective total and leaves the order in its current state. Pause further spend while the balance is short. Route a missed top-up window to admin resolution rather than releasing consumed capacity. Calculate available funds as verified amounts minus requested, approved and settled refunds. On a price reduction, allocate refunds against verified payments in stable payment-ID order.

Authorize each line purchase before the shopper commits externally. Under the order lock, check the verified effective balance, actor, purchase schedule and unresolved line changes. Append a single purchase authorization audit event keyed by order item and carrying the effective approved amount. Replays return that authorization. Once authorized, freeze adjustments for that item unless an admin confirms no purchase occurred and records reversal of the authorization. If the external result is ambiguous, reconcile against the authorization and receipt before retrying.

Late money is recorded by an explicit admin exception under order and payment locks using the same verified-transfer uniqueness. The transaction opens or reserves a matching refund, writes audit and leaves the order cancelled. Any additional refund or settlement must respect the same balance rules. External object uploads use staged keys, confirm size/type and hold evidence metadata creation to the business transaction. A bounded sweeper removes unattached or abandoned objects; object deletion is retried idempotently before marking metadata purged.

See [PostgreSQL locking and deadlocks](https://www.postgresql.org/docs/current/explicit-locking.html).
