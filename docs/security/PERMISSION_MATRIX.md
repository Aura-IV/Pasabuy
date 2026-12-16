# PB-08 permission matrix

The role column is a prerequisite. The scope column is evaluated against a trusted resolver for the exact record. Missing resources and failed ownership or grants are concealed with the same response. Eligibility checks apply before any permission is considered.

| Permission                                          | Role                         | Required scope                                                       |
| --------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------- |
| `profile:manage`                                    | Customer or approved shopper | Own profile                                                          |
| `addresses:manage`                                  | Customer                     | Own address or server-derived owner for creation                     |
| `shopper-applications:submit`                       | Customer                     | Own application                                                      |
| `orders:create`, `orders:view-own`                  | Customer                     | Order customer; creation binds the customer to the trusted actor     |
| `payment-evidence:submit`                           | Customer                     | Order customer and eligible payment parent                           |
| `products:manage`, `campaigns:manage`               | Approved shopper             | Assigned owning shopper                                              |
| `orders:view-assigned`                              | Approved shopper             | Assigned shopper on the order                                        |
| `receipt-evidence:submit`, `refund-evidence:submit` | Approved shopper             | Assigned shopper and eligible evidence parent                        |
| `shopper-applications:review`                       | Admin                        | Explicit grant for the target application                            |
| `moderation:perform`                                | Admin                        | Explicit grant for the moderation target                             |
| `accounts:manage-status`                            | Admin                        | Explicit grant for the target account and an audited status workflow |
| `disputes:review`                                   | Admin                        | Explicit grant for the target dispute                                |
| `evidence:review`                                   | Admin                        | Explicit evidence grant for this case/order and record               |
| `administration:access`                             | Admin                        | Explicit grant for the approved administrative function              |

An order-review or dispute grant does not automatically include permission to read private proof. PB-11 remains responsible for authorized participant file operations and confirms parent relationships, writability, and purge state. Additional privileges require a named permission and tested resource scope. The matrix is an authorization contract for future product work.
