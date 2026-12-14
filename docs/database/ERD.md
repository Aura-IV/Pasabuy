# Pasabuy database ERD

PB-04 proposes 29 tables for Philippine domestic transactions in PHP, subject to PRD v1.1 reconciliation. Better Auth owns the four authentication tables. Application roles, commerce and audit use separate tables. The [data dictionary](DATA_DICTIONARY.md) specifies defaults, nullability and referential actions. The [constraints and indexes](CONSTRAINTS_AND_INDEXES.md) define composite keys, query indexes and transaction invariants.

```mermaid
erDiagram
    users {
        text id PK
        text name
        text email UK
        boolean email_verified
        text image
        timestamptz created_at
        timestamptz updated_at
    }
    sessions {
        text id PK
        text user_id FK
        text token UK
        timestamptz expires_at
        text ip_address
        text user_agent
        timestamptz created_at
        timestamptz updated_at
    }
    accounts {
        text id PK
        text user_id FK
        text provider_id
        text account_id
        text access_token
        text refresh_token
        text id_token
        timestamptz access_token_expires_at
        timestamptz refresh_token_expires_at
        text scope
        text password
        timestamptz created_at
        timestamptz updated_at
    }
    verifications {
        text id PK
        text identifier
        text value
        timestamptz expires_at
        timestamptz created_at
        timestamptz updated_at
    }
    user_profiles {
        text user_id PK,FK
        text display_name
        text phone
        text role
        text status
        timestamptz created_at
        timestamptz updated_at
    }
    shopper_applications {
        bigint id PK
        text applicant_id FK
        text reviewer_id FK
        text status
        text decision_code
        timestamptz decided_at
        timestamptz created_at
        timestamptz updated_at
    }
    delivery_addresses {
        bigint id PK
        text owner_id FK
        text label
        text recipient
        text phone
        text line1
        text line2
        text barangay
        text city
        text province
        text postal_code
        boolean is_default
        timestamptz created_at
        timestamptz updated_at
    }
    categories {
        bigint id PK
        text slug UK
        text name
        timestamptz archived_at
        timestamptz created_at
        timestamptz updated_at
    }
    products {
        bigint id PK
        text shopper_id FK
        bigint category_id FK
        text name
        text description
        bigint price_centavos
        text status
        timestamptz created_at
        timestamptz updated_at
    }
    product_images {
        bigint id PK
        bigint product_id FK
        text object_key UK
        text alt_text
        integer position
        timestamptz created_at
        timestamptz updated_at
    }
    campaigns {
        bigint id PK
        text shopper_id FK
        text title
        text status
        timestamptz cutoff_at
        timestamptz purchase_at
        integer capacity_units
        integer allocated_units
        bigint service_fee_centavos
        timestamptz created_at
        timestamptz updated_at
    }
    campaign_products {
        bigint campaign_id PK,FK
        bigint product_id PK,FK
        timestamptz created_at
        timestamptz updated_at
    }
    purchase_requests {
        bigint id PK
        text customer_id FK
        text shopper_id FK
        text item_name
        text details
        integer quantity
        text status
        timestamptz created_at
        timestamptz updated_at
    }
    quotations {
        bigint id PK
        bigint request_id FK
        integer revision
        bigint unit_price_centavos
        bigint service_fee_centavos
        bigint delivery_fee_centavos
        text fulfillment_method
        timestamptz expires_at
        text status
        timestamptz decided_at
        timestamptz created_at
        timestamptz updated_at
    }
    carts {
        bigint id PK
        text customer_id FK
        bigint campaign_id FK
        text status
        timestamptz created_at
        timestamptz updated_at
    }
    cart_items {
        bigint cart_id PK,FK
        bigint product_id PK,FK
        integer quantity
        timestamptz created_at
        timestamptz updated_at
    }
    orders {
        bigint id PK
        text customer_id FK
        text shopper_id FK
        bigint campaign_id FK
        bigint cart_id FK,UK
        bigint quotation_id FK,UK
        text checkout_key
        text request_hash
        text status
        text fulfillment_method
        bigint merchandise_centavos
        bigint service_fee_centavos
        bigint delivery_fee_centavos
        bigint total_centavos
        integer reserved_units
        timestamptz payment_due_at
        timestamptz created_at
        timestamptz updated_at
    }
    order_items {
        bigint id PK
        bigint order_id FK
        bigint product_id FK
        text item_name
        integer quantity
        bigint unit_price_centavos
        timestamptz created_at
    }
    order_status_history {
        bigint id PK
        bigint order_id FK
        text actor_id FK
        text from_status
        text to_status
        text reason_code
        timestamptz created_at
    }
    purchase_changes {
        bigint id PK
        bigint order_item_id FK
        text shopper_id FK
        text decided_by FK
        text kind
        text proposed_name
        bigint proposed_unit_price_centavos
        text status
        timestamptz expires_at
        timestamptz decided_at
        timestamptz created_at
        timestamptz updated_at
    }
    payments {
        bigint id PK
        bigint order_id FK
        text submitted_by FK
        text submission_key
        text method
        text recipient_fingerprint
        text reference_fingerprint
        bigint amount_centavos
        text status
        timestamptz created_at
        timestamptz updated_at
    }
    payment_verifications {
        bigint payment_id PK,FK
        text reviewer_id FK
        text outcome
        text reason_code
        timestamptz created_at
    }
    purchase_receipts {
        bigint id PK
        bigint order_id FK
        text uploaded_by FK
        bigint purchase_amount_centavos
        timestamptz purchased_at
        timestamptz created_at
    }
    refunds {
        bigint id PK
        bigint payment_id FK
        text requested_by FK
        text approved_by FK
        text settled_by FK
        bigint amount_centavos
        text request_key
        text settlement_fingerprint
        text status
        text reason_code
        timestamptz created_at
        timestamptz updated_at
    }
    deliveries {
        bigint order_id PK,FK
        text status
        text recipient
        text phone
        text line1
        text line2
        text barangay
        text city
        text province
        text postal_code
        timestamptz redacted_at
        text handoff_location
        timestamptz handoff_at
        text courier_name
        text tracking_code
        timestamptz completed_at
        timestamptz created_at
        timestamptz updated_at
    }
    private_files {
        bigint id PK
        text uploaded_by FK
        bigint payment_id FK
        bigint receipt_id FK
        bigint refund_id FK
        text object_key UK
        text mime_type
        bigint byte_count
        timestamptz purged_at
        timestamptz created_at
    }
    notifications {
        bigint id PK
        text recipient_id FK
        bigint order_id FK
        text kind
        text event_key
        timestamptz read_at
        timestamptz created_at
    }
    disputes {
        bigint id PK
        bigint order_id FK
        text opened_by FK
        text assigned_to FK
        text status
        text reason_code
        text details
        text resolution_code
        timestamptz resolved_at
        timestamptz created_at
        timestamptz updated_at
    }
    audit_logs {
        bigint id PK
        text actor_id FK
        bigint order_id FK
        bigint payment_id FK
        bigint refund_id FK
        text action
        text subject_type
        text subject_key
        text correlation_id
        jsonb details
        timestamptz created_at
    }
    users ||..o{ sessions : user
    users ||..o{ accounts : user
    users ||--o| user_profiles : user
    user_profiles ||..o{ shopper_applications : applicant
    user_profiles |o..o{ shopper_applications : reviewer
    user_profiles ||..o{ delivery_addresses : owner
    user_profiles ||..o{ products : shopper
    categories ||..o{ products : category
    products ||..o{ product_images : product
    user_profiles ||..o{ campaigns : shopper
    campaigns ||--o{ campaign_products : contains_offer
    products ||--o{ campaign_products : offers_product
    user_profiles ||..o{ purchase_requests : customer
    user_profiles ||..o{ purchase_requests : shopper
    purchase_requests ||..o{ quotations : request
    user_profiles ||..o{ carts : customer
    campaigns ||..o{ carts : campaign
    carts ||--o{ cart_items : contains_line
    products ||--o{ cart_items : selected_product
    user_profiles ||..o{ orders : customer
    user_profiles ||..o{ orders : shopper
    campaigns |o..o{ orders : campaign
    carts |o..o| orders : cart
    quotations |o..o| orders : quotation
    orders ||..o{ order_items : order
    products |o..o{ order_items : product
    orders ||..o{ order_status_history : order
    user_profiles |o..o{ order_status_history : actor
    order_items ||..o{ purchase_changes : order_item
    user_profiles ||..o{ purchase_changes : shopper
    user_profiles |o..o{ purchase_changes : decided_by
    orders ||..o{ payments : order
    user_profiles ||..o{ payments : submitted_by
    payments ||--o| payment_verifications : payment
    user_profiles ||..o{ payment_verifications : reviewer
    orders ||..o{ purchase_receipts : order
    user_profiles ||..o{ purchase_receipts : uploaded_by
    payments ||..o{ refunds : payment
    user_profiles ||..o{ refunds : requested_by
    user_profiles |o..o{ refunds : approved_by
    user_profiles |o..o{ refunds : settled_by
    orders ||--o| deliveries : order
    user_profiles ||..o{ private_files : uploaded_by
    payments |o..o{ private_files : payment
    purchase_receipts |o..o{ private_files : receipt
    refunds |o..o{ private_files : refund
    user_profiles ||..o{ notifications : recipient
    orders |o..o{ notifications : order
    orders ||..o{ disputes : order
    user_profiles ||..o{ disputes : opened_by
    user_profiles |o..o{ disputes : assigned_to
    user_profiles |o..o{ audit_logs : actor
    orders |o..o{ audit_logs : order
    payments |o..o{ audit_logs : payment
    refunds |o..o{ audit_logs : refund
```

A parent can have zero children before a workflow starts. A mandatory FK gives each child one parent. Nullable FKs permit zero or one parent alongside any listed cross-column constraints. PK/FK and unique FK relationships limit a parent to one matching child. Campaign offers and cart selections use composite keys to implement many-to-many relationships. Each order has either a campaign/cart origin or a quotation origin. Each accepted quotation can create at most one order, and each cart can create at most one order. A private file has exactly one evidence target. Diagram edges draw these alternatives separately. Audit subject keys are descriptive identifiers for events whose targets have no typed FK, and verification identifiers belong to the auth adapter's challenge lookup.
