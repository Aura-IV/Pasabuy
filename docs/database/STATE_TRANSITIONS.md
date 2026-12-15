# State transitions

The transitions below are exhaustive for the proposed MVP. The server rejects unlisted edges and stale requests. A retry may return an already committed result after checking the actor and operation identity. State changes and their audit or history records commit together. System jobs run with explicit service authority and use the same guards as interactive actions.

## Campaign

| From                     | To        | Actor and guard                                                                                                                        |
| ------------------------ | --------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| draft                    | published | Approved active owner with valid purchase schedule, future cutoff, capacity and at least one valid offer                               |
| draft, published, closed | cancelled | Active owner or admin, after resolving all reservations and paid commitments; otherwise close intake and resolve affected orders first |
| published                | closed    | Owner/admin closes intake or system observes cutoff; existing commitments continue                                                     |
| closed                   | completed | Owner/admin confirms all orders terminal and required reconciliation complete                                                          |

New checkout rejects a published campaign at cutoff even before the sweeper closes it. A campaign cannot reopen. After the first reservation, price changes affect future checkout only, cutoff and purchase schedule stay fixed, and capacity cannot drop below allocated units.

## Quotation and request

| From    | To        | Actor and guard                                                                           |
| ------- | --------- | ----------------------------------------------------------------------------------------- |
| offered | accepted  | Customer before expiry; same transaction creates order and closes request as converted    |
| offered | rejected  | Customer before expiry                                                                    |
| offered | withdrawn | Assigned shopper before expiry, or transaction supersedes the quote or closes the request |
| offered | expired   | System or request handler at/after expiration                                             |

A request starts open. It becomes converted only by acceptance or closed by owner cancellation/admin moderation, withdrawing outstanding offers. Offer versions are immutable in price, quantity terms and delivery method. Only state and decision timestamp change. Accepted, rejected, withdrawn and expired are terminal.

## Order

| From                          | To         | Actor and guard                                                                                                                   |
| ----------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------- |
| awaiting_payment              | paid       | Payment verifier confirms sufficient net funds before deadline                                                                    |
| awaiting_payment              | cancelled  | Customer, permitted admin or expiry job; record reason, release reservation and handle pending or verified funds                  |
| paid                          | purchasing | Active assigned shopper, or audited admin resolution, after due purchase time when campaign-based, funds check and approval gates |
| paid                          | cancelled  | Permitted actor under cancellation policy; reserve refunds and release unused units                                               |
| purchasing                    | ready      | Shopper confirms all units, resolves adjustments, rechecks funds and records receipt                                              |
| purchasing, ready, fulfilling | cancelled  | Admin exception with reason, dispute/settlement handling and consumed capacity preserved                                          |
| ready                         | fulfilling | Shopper starts courier or schedules verified pickup/meetup                                                                        |
| fulfilling                    | completed  | Delivery completed and effective balance reconciled                                                                               |

States are monotone through the main flow. An order stays in its existing state during an approved top-up process, but work requiring funds stops. Cancellation after purchase requires audited admin resolution. Completed and cancelled are terminal; refunds and disputes proceed independently. Payment expiry applies only to awaiting-payment orders and never authorizes spending unverified funds.

## Payment and refund

| Entity  | From                | To        | Actor and guard                                                                                                                                     |
| ------- | ------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Payment | submitted           | verified  | Assigned shopper or authorized admin verifies independent transfer evidence, duplicate scope, the applicable initial or top-up deadline, and amount |
| Payment | submitted           | rejected  | Same verifier with reason and immutable decision                                                                                                    |
| Payment | submitted           | expired   | System or cancellation operation under the order lock                                                                                               |
| Payment | expired             | verified  | Admin-only late-transfer reconciliation with linked refund reservation and audit; cancelled order remains terminal                                  |
| Refund  | requested           | approved  | Authorized admin or designated reviewer checks amount and policy                                                                                    |
| Refund  | requested           | rejected  | Reviewer records reason in audit                                                                                                                    |
| Refund  | requested, approved | cancelled | Authorized actor confirms no transfer was sent or remains uncertain                                                                                 |
| Refund  | approved            | settled   | Authorized operator confirms direct external transfer under the recorded reference                                                                  |

Payment corrections use a fresh claim with its own idempotency key. Verified transfer facts remain fixed. A late transfer first reported after cancellation is ingested through the same audited exception workflow and is immediately reserved for refund. A refund remains approved during ambiguous settlement until staff reconcile the external result. Settled, rejected and cancelled refunds are terminal.

## Delivery

| From                       | To         | Actor and guard                                                                                                                 |
| -------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------- |
| pending                    | scheduled  | Shopper, after ready state, supplies pickup/meetup time and place or courier arrangements                                       |
| scheduled                  | in_transit | Shopper confirms courier handoff with carrier and tracking data when available                                                  |
| scheduled                  | completed  | Shopper/customer confirmation per policy for pickup or meetup                                                                   |
| in_transit                 | completed  | Confirmed courier delivery                                                                                                      |
| scheduled, in_transit      | failed     | Shopper or admin records failed handoff with reason                                                                             |
| failed                     | scheduled  | Shopper reschedules after confirming arrangements                                                                               |
| pending, scheduled, failed | cancelled  | Order cancellation or authorized resolution; in-transit cancellation requires confirmation shipment was intercepted or returned |

Completed and cancelled delivery states are terminal. A failed in-transit cancellation uses an admin-confirmed failure event, then cancellation. Delivery method comes from the order snapshot. Require courier address fields at checkout, and require scheduled time/location for pickup or meetup before handoff. Status changes do not modify the captured delivery address.
