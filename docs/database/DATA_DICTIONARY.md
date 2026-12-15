# Data dictionary

This is a proposed physical schema. All columns are required unless marked nullable. A dash under Default means the writer supplies the value for required fields, or PostgreSQL stores NULL when a nullable field is omitted. All FKs use ON UPDATE RESTRICT. ON DELETE RESTRICT applies except where CASCADE is explicit. Identity columns use GENERATED ALWAYS AS IDENTITY. Each creation timestamp defaults to the transaction timestamp. Writers set each mutable row's updated_at in the transaction on change. Tables with creation timestamps only contain immutable facts or explicitly single-purpose updates such as inbox reads and evidence purges.

All amount fields store whole PHP centavos as bigint with a uniform range of 0–999,999,999,999. Use BigInt in application arithmetic and decimal strings across JSON boundaries. The limit also applies to order totals. Hash and fingerprint columns are lowercase 64-character hex values. Normalize email before insert using the configured auth policy. Country is implicitly PH. Treat postal codes and tracking codes as text.

## `users`

Authentication identity. Retention proposal: identity record, anonymize after closure when eligible.

| Column           | PostgreSQL type | Nullable | Default | Key / reference |
| ---------------- | --------------- | -------- | ------- | --------------- |
| `id`             | `text`          | No       | —       | PK              |
| `name`           | `text`          | No       | —       | —               |
| `email`          | `text`          | No       | —       | UNIQUE          |
| `email_verified` | `boolean`       | No       | `false` | —               |
| `image`          | `text`          | Yes      | —       | —               |
| `created_at`     | `timestamptz`   | No       | `now()` | —               |
| `updated_at`     | `timestamptz`   | No       | `now()` | —               |

## `sessions`

Database-backed login sessions. Retention proposal: purge revoked and expired sessions promptly.

| Column       | PostgreSQL type | Nullable | Default | Key / reference                  |
| ------------ | --------------- | -------- | ------- | -------------------------------- |
| `id`         | `text`          | No       | —       | PK                               |
| `user_id`    | `text`          | No       | —       | FK → `users.id` (delete CASCADE) |
| `token`      | `text`          | No       | —       | UNIQUE                           |
| `expires_at` | `timestamptz`   | No       | —       | —                                |
| `ip_address` | `text`          | Yes      | —       | —                                |
| `user_agent` | `text`          | Yes      | —       | —                                |
| `created_at` | `timestamptz`   | No       | `now()` | —                                |
| `updated_at` | `timestamptz`   | No       | `now()` | —                                |

## `accounts`

Provider identity or password credential. Retention proposal: remove on account closure after revocation.

| Column                     | PostgreSQL type | Nullable | Default | Key / reference                  |
| -------------------------- | --------------- | -------- | ------- | -------------------------------- |
| `id`                       | `text`          | No       | —       | PK                               |
| `user_id`                  | `text`          | No       | —       | FK → `users.id` (delete CASCADE) |
| `provider_id`              | `text`          | No       | —       | —                                |
| `account_id`               | `text`          | No       | —       | —                                |
| `access_token`             | `text`          | Yes      | —       | —                                |
| `refresh_token`            | `text`          | Yes      | —       | —                                |
| `id_token`                 | `text`          | Yes      | —       | —                                |
| `access_token_expires_at`  | `timestamptz`   | Yes      | —       | —                                |
| `refresh_token_expires_at` | `timestamptz`   | Yes      | —       | —                                |
| `scope`                    | `text`          | Yes      | —       | —                                |
| `password`                 | `text`          | Yes      | —       | —                                |
| `created_at`               | `timestamptz`   | No       | `now()` | —                                |
| `updated_at`               | `timestamptz`   | No       | `now()` | —                                |

- UNIQUE `provider_id,account_id`

## `verifications`

Short-lived authentication challenges. Retention proposal: purge on consumption or expiry per auth adapter.

| Column       | PostgreSQL type | Nullable | Default | Key / reference |
| ------------ | --------------- | -------- | ------- | --------------- |
| `id`         | `text`          | No       | —       | PK              |
| `identifier` | `text`          | No       | —       | —               |
| `value`      | `text`          | No       | —       | —               |
| `expires_at` | `timestamptz`   | No       | —       | —               |
| `created_at` | `timestamptz`   | No       | `now()` | —               |
| `updated_at` | `timestamptz`   | No       | `now()` | —               |

## `user_profiles`

Profile and account authority. Retention proposal: anonymize personal fields when eligible, preserve authority tombstone.

| Column         | PostgreSQL type | Nullable | Default    | Key / reference     |
| -------------- | --------------- | -------- | ---------- | ------------------- |
| `user_id`      | `text`          | No       | —          | PK, FK → `users.id` |
| `display_name` | `text`          | Yes      | —          | —                   |
| `phone`        | `text`          | Yes      | —          | —                   |
| `role`         | `text`          | No       | `customer` | —                   |
| `status`       | `text`          | No       | `active`   | —                   |
| `created_at`   | `timestamptz`   | No       | `now()`    | —                   |
| `updated_at`   | `timestamptz`   | No       | `now()`    | —                   |

- CHECK `role IN ('customer','shopper','admin')`
- CHECK `status IN ('active','suspended','closed')`

## `shopper_applications`

Application and administrative decision history. Retention proposal: retain decisions, purge sensitive application details under approved schedule.

| Column          | PostgreSQL type | Nullable | Default    | Key / reference              |
| --------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`            | `bigint`        | No       | `identity` | PK                           |
| `applicant_id`  | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `reviewer_id`   | `text`          | Yes      | —          | FK → `user_profiles.user_id` |
| `status`        | `text`          | No       | `pending`  | —                            |
| `decision_code` | `text`          | Yes      | —          | —                            |
| `decided_at`    | `timestamptz`   | Yes      | —          | —                            |
| `created_at`    | `timestamptz`   | No       | `now()`    | —                            |
| `updated_at`    | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `status IN ('pending','approved','rejected','revoked')`
- CHECK `(status = 'pending') = (decided_at IS NULL)`
- CHECK `(reviewer_id IS NULL) = (decided_at IS NULL)`
- CHECK `status = 'pending' OR decision_code IS NOT NULL`

## `delivery_addresses`

Reusable owned domestic address. Retention proposal: delete on request or account closure.

| Column        | PostgreSQL type | Nullable | Default    | Key / reference              |
| ------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`          | `bigint`        | No       | `identity` | PK                           |
| `owner_id`    | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `label`       | `text`          | No       | —          | —                            |
| `recipient`   | `text`          | No       | —          | —                            |
| `phone`       | `text`          | No       | —          | —                            |
| `line1`       | `text`          | No       | —          | —                            |
| `line2`       | `text`          | Yes      | —          | —                            |
| `barangay`    | `text`          | Yes      | —          | —                            |
| `city`        | `text`          | No       | —          | —                            |
| `province`    | `text`          | No       | —          | —                            |
| `postal_code` | `text`          | No       | —          | —                            |
| `is_default`  | `boolean`       | No       | `false`    | —                            |
| `created_at`  | `timestamptz`   | No       | `now()`    | —                            |
| `updated_at`  | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `postal_code ~ '^[0-9]{4}$'`

## `categories`

Catalog taxonomy. Retention proposal: retain referenced categories, archive instead of deleting.

| Column        | PostgreSQL type | Nullable | Default    | Key / reference |
| ------------- | --------------- | -------- | ---------- | --------------- |
| `id`          | `bigint`        | No       | `identity` | PK              |
| `slug`        | `text`          | No       | —          | UNIQUE          |
| `name`        | `text`          | No       | —          | —               |
| `archived_at` | `timestamptz`   | Yes      | —          | —               |
| `created_at`  | `timestamptz`   | No       | `now()`    | —               |
| `updated_at`  | `timestamptz`   | No       | `now()`    | —               |

## `products`

Shopper-owned catalog listing. Retention proposal: archive and retain referenced identities.

| Column           | PostgreSQL type | Nullable | Default    | Key / reference              |
| ---------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`             | `bigint`        | No       | `identity` | PK                           |
| `shopper_id`     | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `category_id`    | `bigint`        | No       | —          | FK → `categories.id`         |
| `name`           | `text`          | No       | —          | —                            |
| `description`    | `text`          | No       | —          | —                            |
| `price_centavos` | `bigint`        | No       | —          | —                            |
| `status`         | `text`          | No       | `draft`    | —                            |
| `created_at`     | `timestamptz`   | No       | `now()`    | —                            |
| `updated_at`     | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `status IN ('draft','active','unavailable','archived')`

## `product_images`

Public catalog media metadata. Retention proposal: delete obsolete metadata and object after unlink.

| Column       | PostgreSQL type | Nullable | Default    | Key / reference                     |
| ------------ | --------------- | -------- | ---------- | ----------------------------------- |
| `id`         | `bigint`        | No       | `identity` | PK                                  |
| `product_id` | `bigint`        | No       | —          | FK → `products.id` (delete CASCADE) |
| `object_key` | `text`          | No       | —          | UNIQUE                              |
| `alt_text`   | `text`          | Yes      | —          | —                                   |
| `position`   | `integer`       | No       | —          | —                                   |
| `created_at` | `timestamptz`   | No       | `now()`    | —                                   |
| `updated_at` | `timestamptz`   | No       | `now()`    | —                                   |

- UNIQUE `product_id,position`
- CHECK `position >= 0`

## `campaigns`

Shopper-owned purchase batch and reservation counter. Retention proposal: retain while referenced, archive operational views.

| Column                 | PostgreSQL type | Nullable | Default    | Key / reference              |
| ---------------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`                   | `bigint`        | No       | `identity` | PK                           |
| `shopper_id`           | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `title`                | `text`          | No       | —          | —                            |
| `status`               | `text`          | No       | `draft`    | —                            |
| `cutoff_at`            | `timestamptz`   | No       | —          | —                            |
| `purchase_at`          | `timestamptz`   | No       | —          | —                            |
| `capacity_units`       | `integer`       | No       | —          | —                            |
| `allocated_units`      | `integer`       | No       | `0`        | —                            |
| `service_fee_centavos` | `bigint`        | No       | —          | —                            |
| `created_at`           | `timestamptz`   | No       | `now()`    | —                            |
| `updated_at`           | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `status IN ('draft','published','closed','completed','cancelled')`
- CHECK `cutoff_at < purchase_at`
- CHECK `capacity_units > 0 AND allocated_units BETWEEN 0 AND capacity_units`

## `campaign_products`

Products offered in a campaign. Retention proposal: retain while referenced.

| Column        | PostgreSQL type | Nullable | Default | Key / reference     |
| ------------- | --------------- | -------- | ------- | ------------------- |
| `campaign_id` | `bigint`        | No       | —       | FK → `campaigns.id` |
| `product_id`  | `bigint`        | No       | —       | FK → `products.id`  |
| `created_at`  | `timestamptz`   | No       | `now()` | —                   |
| `updated_at`  | `timestamptz`   | No       | `now()` | —                   |

- PRIMARY KEY `campaign_id,product_id`

## `purchase_requests`

One custom item specification per request. Retention proposal: purge free text when eligible, preserve referenced request identity.

| Column        | PostgreSQL type | Nullable | Default    | Key / reference              |
| ------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`          | `bigint`        | No       | `identity` | PK                           |
| `customer_id` | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `shopper_id`  | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `item_name`   | `text`          | No       | —          | —                            |
| `details`     | `text`          | Yes      | —          | —                            |
| `quantity`    | `integer`       | No       | —          | —                            |
| `status`      | `text`          | No       | `open`     | —                            |
| `created_at`  | `timestamptz`   | No       | `now()`    | —                            |
| `updated_at`  | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `customer_id <> shopper_id`
- CHECK `quantity > 0`
- CHECK `status IN ('open','converted','closed')`

## `quotations`

Versioned commercial proposal with one accepted quote per request. Retention proposal: retain commercial facts with orders.

| Column                  | PostgreSQL type | Nullable | Default    | Key / reference             |
| ----------------------- | --------------- | -------- | ---------- | --------------------------- |
| `id`                    | `bigint`        | No       | `identity` | PK                          |
| `request_id`            | `bigint`        | No       | —          | FK → `purchase_requests.id` |
| `revision`              | `integer`       | No       | —          | —                           |
| `unit_price_centavos`   | `bigint`        | No       | —          | —                           |
| `service_fee_centavos`  | `bigint`        | No       | —          | —                           |
| `delivery_fee_centavos` | `bigint`        | No       | —          | —                           |
| `fulfillment_method`    | `text`          | No       | —          | —                           |
| `expires_at`            | `timestamptz`   | No       | —          | —                           |
| `status`                | `text`          | No       | `offered`  | —                           |
| `decided_at`            | `timestamptz`   | Yes      | —          | —                           |
| `created_at`            | `timestamptz`   | No       | `now()`    | —                           |
| `updated_at`            | `timestamptz`   | No       | `now()`    | —                           |

- UNIQUE `request_id,revision`
- CHECK `revision > 0 AND expires_at > created_at`
- CHECK `status IN ('offered','accepted','rejected','expired','withdrawn')`
- CHECK `(status = 'offered') = (decided_at IS NULL)`
- CHECK `fulfillment_method IN ('pickup','meetup','courier')`

## `carts`

One open cart per customer and campaign. Retention proposal: purge abandoned carts and lines, retain converted cart header while referenced.

| Column        | PostgreSQL type | Nullable | Default    | Key / reference              |
| ------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`          | `bigint`        | No       | `identity` | PK                           |
| `customer_id` | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `campaign_id` | `bigint`        | No       | —          | FK → `campaigns.id`          |
| `status`      | `text`          | No       | `open`     | —                            |
| `created_at`  | `timestamptz`   | No       | `now()`    | —                            |
| `updated_at`  | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `status IN ('open','converted','abandoned')`

## `cart_items`

Desired units of one campaign product. Retention proposal: follows cart.

| Column       | PostgreSQL type | Nullable | Default | Key / reference                  |
| ------------ | --------------- | -------- | ------- | -------------------------------- |
| `cart_id`    | `bigint`        | No       | —       | FK → `carts.id` (delete CASCADE) |
| `product_id` | `bigint`        | No       | —       | FK → `products.id`               |
| `quantity`   | `integer`       | No       | —       | —                                |
| `created_at` | `timestamptz`   | No       | `now()` | —                                |
| `updated_at` | `timestamptz`   | No       | `now()` | —                                |

- PRIMARY KEY `cart_id,product_id`
- CHECK `quantity > 0`

## `orders`

Commercial snapshot plus current transaction state. Retention proposal: retain commercial facts, remove no eligible row while under hold.

| Column                  | PostgreSQL type | Nullable | Default            | Key / reference              |
| ----------------------- | --------------- | -------- | ------------------ | ---------------------------- |
| `id`                    | `bigint`        | No       | `identity`         | PK                           |
| `customer_id`           | `text`          | No       | —                  | FK → `user_profiles.user_id` |
| `shopper_id`            | `text`          | No       | —                  | FK → `user_profiles.user_id` |
| `campaign_id`           | `bigint`        | Yes      | —                  | FK → `campaigns.id`          |
| `cart_id`               | `bigint`        | Yes      | —                  | UNIQUE, FK → `carts.id`      |
| `quotation_id`          | `bigint`        | Yes      | —                  | UNIQUE, FK → `quotations.id` |
| `checkout_key`          | `text`          | No       | —                  | —                            |
| `request_hash`          | `text`          | No       | —                  | —                            |
| `status`                | `text`          | No       | `awaiting_payment` | —                            |
| `fulfillment_method`    | `text`          | No       | —                  | —                            |
| `merchandise_centavos`  | `bigint`        | No       | —                  | —                            |
| `service_fee_centavos`  | `bigint`        | No       | —                  | —                            |
| `delivery_fee_centavos` | `bigint`        | No       | —                  | —                            |
| `total_centavos`        | `bigint`        | No       | —                  | —                            |
| `reserved_units`        | `integer`       | No       | —                  | —                            |
| `payment_due_at`        | `timestamptz`   | No       | —                  | —                            |
| `created_at`            | `timestamptz`   | No       | `now()`            | —                            |
| `updated_at`            | `timestamptz`   | No       | `now()`            | —                            |

- UNIQUE `customer_id,checkout_key`
- CHECK `customer_id <> shopper_id`
- CHECK `(campaign_id IS NOT NULL AND cart_id IS NOT NULL AND quotation_id IS NULL AND reserved_units > 0) OR (campaign_id IS NULL AND cart_id IS NULL AND quotation_id IS NOT NULL AND reserved_units = 0)`
- CHECK `fulfillment_method IN ('pickup','meetup','courier')`
- CHECK `total_centavos = merchandise_centavos + service_fee_centavos + delivery_fee_centavos AND total_centavos > 0`
- CHECK `payment_due_at > created_at`
- CHECK `status IN ('awaiting_payment','paid','purchasing','ready','fulfilling','completed','cancelled')`

## `order_items`

Immutable purchased-line baseline. Retention proposal: retain with order.

| Column                | PostgreSQL type | Nullable | Default    | Key / reference    |
| --------------------- | --------------- | -------- | ---------- | ------------------ |
| `id`                  | `bigint`        | No       | `identity` | PK                 |
| `order_id`            | `bigint`        | No       | —          | FK → `orders.id`   |
| `product_id`          | `bigint`        | Yes      | —          | FK → `products.id` |
| `item_name`           | `text`          | No       | —          | —                  |
| `quantity`            | `integer`       | No       | —          | —                  |
| `unit_price_centavos` | `bigint`        | No       | —          | —                  |
| `created_at`          | `timestamptz`   | No       | `now()`    | —                  |

- CHECK `quantity > 0`

## `order_status_history`

Append-only order lifecycle log. Retention proposal: retain with order.

| Column        | PostgreSQL type | Nullable | Default    | Key / reference              |
| ------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`          | `bigint`        | No       | `identity` | PK                           |
| `order_id`    | `bigint`        | No       | —          | FK → `orders.id`             |
| `actor_id`    | `text`          | Yes      | —          | FK → `user_profiles.user_id` |
| `from_status` | `text`          | Yes      | —          | —                            |
| `to_status`   | `text`          | No       | —          | —                            |
| `reason_code` | `text`          | Yes      | —          | —                            |
| `created_at`  | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `from_status IS DISTINCT FROM to_status`
- CHECK `from_status IS NOT NULL OR to_status = 'awaiting_payment'`
- CHECK `to_status IN ('awaiting_payment','paid','purchasing','ready','fulfilling','completed','cancelled')`
- CHECK `from_status IN ('awaiting_payment','paid','purchasing','ready','fulfilling','completed','cancelled')`
- CHECK `to_status <> 'cancelled' OR reason_code IS NOT NULL`

## `purchase_changes`

Customer decision on proposed full-line replacement or price. Retention proposal: retain decisions and price facts with order.

| Column                         | PostgreSQL type | Nullable | Default    | Key / reference              |
| ------------------------------ | --------------- | -------- | ---------- | ---------------------------- |
| `id`                           | `bigint`        | No       | `identity` | PK                           |
| `order_item_id`                | `bigint`        | No       | —          | FK → `order_items.id`        |
| `shopper_id`                   | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `decided_by`                   | `text`          | Yes      | —          | FK → `user_profiles.user_id` |
| `kind`                         | `text`          | No       | —          | —                            |
| `proposed_name`                | `text`          | No       | —          | —                            |
| `proposed_unit_price_centavos` | `bigint`        | No       | —          | —                            |
| `status`                       | `text`          | No       | `pending`  | —                            |
| `expires_at`                   | `timestamptz`   | No       | —          | —                            |
| `decided_at`                   | `timestamptz`   | Yes      | —          | —                            |
| `created_at`                   | `timestamptz`   | No       | `now()`    | —                            |
| `updated_at`                   | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `kind IN ('price','substitution')`
- CHECK `status IN ('pending','approved','rejected','expired','withdrawn')`
- CHECK `(status = 'pending') = (decided_at IS NULL)`
- CHECK `(decided_by IS NOT NULL) = (status IN ('approved','rejected'))`
- CHECK `expires_at > created_at`

## `payments`

Customer transfer claim and verification state. Retention proposal: retain financial facts and keyed reference with order.

| Column                  | PostgreSQL type | Nullable | Default     | Key / reference              |
| ----------------------- | --------------- | -------- | ----------- | ---------------------------- |
| `id`                    | `bigint`        | No       | `identity`  | PK                           |
| `order_id`              | `bigint`        | No       | —           | FK → `orders.id`             |
| `submitted_by`          | `text`          | No       | —           | FK → `user_profiles.user_id` |
| `submission_key`        | `text`          | No       | —           | —                            |
| `method`                | `text`          | No       | —           | —                            |
| `recipient_fingerprint` | `text`          | No       | —           | —                            |
| `reference_fingerprint` | `text`          | No       | —           | —                            |
| `amount_centavos`       | `bigint`        | No       | —           | —                            |
| `status`                | `text`          | No       | `submitted` | —                            |
| `created_at`            | `timestamptz`   | No       | `now()`     | —                            |
| `updated_at`            | `timestamptz`   | No       | `now()`     | —                            |

- UNIQUE `order_id,submission_key`
- CHECK `amount_centavos > 0`
- CHECK `status IN ('submitted','verified','rejected','expired')`

## `payment_verifications`

Immutable terminal decision per payment claim. Retention proposal: retain with payment.

| Column        | PostgreSQL type | Nullable | Default | Key / reference              |
| ------------- | --------------- | -------- | ------- | ---------------------------- |
| `payment_id`  | `bigint`        | No       | —       | PK, FK → `payments.id`       |
| `reviewer_id` | `text`          | No       | —       | FK → `user_profiles.user_id` |
| `outcome`     | `text`          | No       | —       | —                            |
| `reason_code` | `text`          | Yes      | —       | —                            |
| `created_at`  | `timestamptz`   | No       | `now()` | —                            |

- CHECK `outcome IN ('verified','rejected')`
- CHECK `outcome <> 'rejected' OR reason_code IS NOT NULL`

## `purchase_receipts`

Purchase evidence and declared receipt amount. Retention proposal: retain non-sensitive metadata, purge object independently.

| Column                     | PostgreSQL type | Nullable | Default    | Key / reference              |
| -------------------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`                       | `bigint`        | No       | `identity` | PK                           |
| `order_id`                 | `bigint`        | No       | —          | FK → `orders.id`             |
| `uploaded_by`              | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `purchase_amount_centavos` | `bigint`        | No       | —          | —                            |
| `purchased_at`             | `timestamptz`   | No       | —          | —                            |
| `created_at`               | `timestamptz`   | No       | `now()`    | —                            |

## `refunds`

Direct refund authorization and settlement record. Retention proposal: retain financial facts and settlement fingerprint.

| Column                   | PostgreSQL type | Nullable | Default     | Key / reference              |
| ------------------------ | --------------- | -------- | ----------- | ---------------------------- |
| `id`                     | `bigint`        | No       | `identity`  | PK                           |
| `payment_id`             | `bigint`        | No       | —           | FK → `payments.id`           |
| `requested_by`           | `text`          | No       | —           | FK → `user_profiles.user_id` |
| `approved_by`            | `text`          | Yes      | —           | FK → `user_profiles.user_id` |
| `settled_by`             | `text`          | Yes      | —           | FK → `user_profiles.user_id` |
| `amount_centavos`        | `bigint`        | No       | —           | —                            |
| `request_key`            | `text`          | No       | —           | —                            |
| `settlement_fingerprint` | `text`          | Yes      | —           | —                            |
| `status`                 | `text`          | No       | `requested` | —                            |
| `reason_code`            | `text`          | No       | —           | —                            |
| `created_at`             | `timestamptz`   | No       | `now()`     | —                            |
| `updated_at`             | `timestamptz`   | No       | `now()`     | —                            |

- UNIQUE `payment_id,request_key`
- CHECK `amount_centavos > 0`
- CHECK `status IN ('requested','approved','settled','rejected','cancelled')`
- CHECK `status NOT IN ('approved','settled') OR approved_by IS NOT NULL`
- CHECK `(status = 'settled') = (settled_by IS NOT NULL)`
- CHECK `(status = 'settled') = (settlement_fingerprint IS NOT NULL)`

## `deliveries`

One fulfillment record per order with private checkout address snapshot. Retention proposal: retain fulfillment facts, redact contact snapshot under approved schedule.

| Column             | PostgreSQL type | Nullable | Default   | Key / reference      |
| ------------------ | --------------- | -------- | --------- | -------------------- |
| `order_id`         | `bigint`        | No       | —         | PK, FK → `orders.id` |
| `status`           | `text`          | No       | `pending` | —                    |
| `recipient`        | `text`          | Yes      | —         | —                    |
| `phone`            | `text`          | Yes      | —         | —                    |
| `line1`            | `text`          | Yes      | —         | —                    |
| `line2`            | `text`          | Yes      | —         | —                    |
| `barangay`         | `text`          | Yes      | —         | —                    |
| `city`             | `text`          | Yes      | —         | —                    |
| `province`         | `text`          | Yes      | —         | —                    |
| `postal_code`      | `text`          | Yes      | —         | —                    |
| `redacted_at`      | `timestamptz`   | Yes      | —         | —                    |
| `handoff_location` | `text`          | Yes      | —         | —                    |
| `handoff_at`       | `timestamptz`   | Yes      | —         | —                    |
| `courier_name`     | `text`          | Yes      | —         | —                    |
| `tracking_code`    | `text`          | Yes      | —         | —                    |
| `completed_at`     | `timestamptz`   | Yes      | —         | —                    |
| `created_at`       | `timestamptz`   | No       | `now()`   | —                    |
| `updated_at`       | `timestamptz`   | No       | `now()`   | —                    |

- CHECK `status IN ('pending','scheduled','in_transit','completed','failed','cancelled')`
- CHECK `(status = 'completed') = (completed_at IS NOT NULL)`

## `private_files`

Private object metadata attached to exactly one evidence record. Retention proposal: delete object after approved retention, keep purge timestamp and safe metadata.

| Column        | PostgreSQL type | Nullable | Default    | Key / reference              |
| ------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`          | `bigint`        | No       | `identity` | PK                           |
| `uploaded_by` | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `payment_id`  | `bigint`        | Yes      | —          | FK → `payments.id`           |
| `receipt_id`  | `bigint`        | Yes      | —          | FK → `purchase_receipts.id`  |
| `refund_id`   | `bigint`        | Yes      | —          | FK → `refunds.id`            |
| `object_key`  | `text`          | Yes      | —          | UNIQUE                       |
| `mime_type`   | `text`          | No       | —          | —                            |
| `byte_count`  | `bigint`        | No       | —          | —                            |
| `purged_at`   | `timestamptz`   | Yes      | —          | —                            |
| `created_at`  | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `num_nonnulls(payment_id,receipt_id,refund_id) = 1`
- CHECK `byte_count > 0`
- CHECK `(object_key IS NULL) = (purged_at IS NOT NULL)`

## `notifications`

In-app event inbox. Retention proposal: purge read and stale rows at approved TTL.

| Column         | PostgreSQL type | Nullable | Default    | Key / reference              |
| -------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`           | `bigint`        | No       | `identity` | PK                           |
| `recipient_id` | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `order_id`     | `bigint`        | Yes      | —          | FK → `orders.id`             |
| `kind`         | `text`          | No       | —          | —                            |
| `event_key`    | `text`          | No       | —          | —                            |
| `read_at`      | `timestamptz`   | Yes      | —          | —                            |
| `created_at`   | `timestamptz`   | No       | `now()`    | —                            |

- UNIQUE `recipient_id,event_key`

## `disputes`

Case concerning one order with optional assigned administrator. Retention proposal: retain case outcome with order, purge detail when eligible.

| Column            | PostgreSQL type | Nullable | Default    | Key / reference              |
| ----------------- | --------------- | -------- | ---------- | ---------------------------- |
| `id`              | `bigint`        | No       | `identity` | PK                           |
| `order_id`        | `bigint`        | No       | —          | FK → `orders.id`             |
| `opened_by`       | `text`          | No       | —          | FK → `user_profiles.user_id` |
| `assigned_to`     | `text`          | Yes      | —          | FK → `user_profiles.user_id` |
| `status`          | `text`          | No       | `open`     | —                            |
| `reason_code`     | `text`          | No       | —          | —                            |
| `details`         | `text`          | Yes      | —          | —                            |
| `resolution_code` | `text`          | Yes      | —          | —                            |
| `resolved_at`     | `timestamptz`   | Yes      | —          | —                            |
| `created_at`      | `timestamptz`   | No       | `now()`    | —                            |
| `updated_at`      | `timestamptz`   | No       | `now()`    | —                            |

- CHECK `status IN ('open','investigating','resolved','dismissed')`
- CHECK `(status IN ('resolved','dismissed')) = (resolved_at IS NOT NULL)`
- CHECK `(resolved_at IS NULL) = (resolution_code IS NULL)`

## `audit_logs`

Append-only admin and financial event trail. Retention proposal: retain redacted events under approved financial and audit schedule.

| Column           | PostgreSQL type | Nullable | Default       | Key / reference              |
| ---------------- | --------------- | -------- | ------------- | ---------------------------- |
| `id`             | `bigint`        | No       | `identity`    | PK                           |
| `actor_id`       | `text`          | Yes      | —             | FK → `user_profiles.user_id` |
| `order_id`       | `bigint`        | Yes      | —             | FK → `orders.id`             |
| `payment_id`     | `bigint`        | Yes      | —             | FK → `payments.id`           |
| `refund_id`      | `bigint`        | Yes      | —             | FK → `refunds.id`            |
| `action`         | `text`          | No       | —             | —                            |
| `subject_type`   | `text`          | No       | —             | —                            |
| `subject_key`    | `text`          | No       | —             | —                            |
| `correlation_id` | `text`          | No       | —             | —                            |
| `details`        | `jsonb`         | No       | `'{}'::jsonb` | —                            |
| `created_at`     | `timestamptz`   | No       | `now()`       | —                            |

- CHECK `jsonb_typeof(details) = 'object'`

## Column semantics

- `users`, `sessions`, `accounts` and `verifications` use opaque adapter-generated IDs. Provider account IDs, challenge values, hashes and tokens are server-only. Auth timestamps and defaults must be compared with the generated schema of the pinned configuration.
- Shopper approval stores the latest decision per application and preserves each transition in audit. Role in `user_profiles` is the source of application authority. Approved or revoked application records are never public.
- Campaign capacity counts units. `allocated_units` includes live reservations and consumed capacity. `orders.reserved_units` stores the original count, and the cancellation event records release when applicable.
- Order items and totals are checkout snapshots. Approved purchase changes add an immutable decision and replacement snapshot without rewriting original prices. Accepted quotations, terminal financial decisions, and settled refund amounts are immutable. `orders.request_hash` fingerprints the normalized checkout payload.
- `payments.recipient_fingerprint` and `reference_fingerprint` are keyed digests. Record the actual transfer reference only in access-limited, redactable evidence. Refund settlement digests include method, destination and external reference. Manual verification is based on independent confirmation of the incoming transfer.
- `deliveries` doubles as the order's fixed shipping address snapshot and mutable fulfillment state. For pickup and meetup the address fields are empty. Scrubbing an eligible address sets `redacted_at` and clears the snapshot contact and address fields. `handoff_location` may also need purging.
- `private_files` contains opaque object keys scoped to one environment. `purged_at` marks confirmed deletion. `notifications.kind` and `audit_logs.action` are server-controlled event names. Keep audit details to an allowlisted set of safe scalar fields. NULL actor means a system-generated event.

See [constraints and indexes](CONSTRAINTS_AND_INDEXES.md) for shared checks and per-table index definitions. Each table automatically receives its PK and declared UNIQUE indexes.
