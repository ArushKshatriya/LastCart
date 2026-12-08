# Data model

The first migration creates users, sessions, shops, products, batches, search, orders and order items. Secure pickup credentials are represented by a unique digest on the order. The remaining tables below describe the production design.

| Domain | Tables and relationships |
| --- | --- |
| Identity | users, accounts, sessions, verification records and merchants. Keep authentication mappings compatible with Better Auth. |
| Stores | shops reference a merchant and carry verification, coordinates and locality. |
| Catalogue | categories, products and product_images. Store object keys for R2 images. |
| Supply | inventory_batches connect shop and product with original and offer paise, quantity, storage notes, date type and cutoff. discount_rules belong to a merchant or shop. |
| Customer | saved_products, carts and cart_items use owner keys and uniqueness constraints on item pairs. |
| Fulfilment | orders are grouped per shop, order_items retain price snapshots, reservations carry their expiry and pickup_tokens store a digest. |
| Operations | notifications, audit_logs, customer reports and recall/suspension records. |

Use foreign keys, nonnegative integer stock and paise checks, positive order quantities, unique auth/session identifiers and scoped idempotency constraints. Use UTC timestamps and display in Asia/Kolkata. Keep best-before, use-by and the independent pickup/sale cutoff explicit. Index active inventory by shop and product, orders by customer and status, and reservations by status and expiry.

D1 documents FTS5 support. Keep a synchronized search projection for product, brand, category, shop and locality. D1's extension list does not document R*Tree, so use indexed coordinate bounds as the baseline and apply Haversine distance to candidates. Test R*Tree in an actual D1 environment before adding it. [Supported SQL extensions](https://developers.cloudflare.com/d1/sql-api/sql-statements/)

For reservation creation, claim the scoped idempotency key and require each conditional stock decrement to succeed in the same atomic D1 batch. Design SQL guards to abort the transaction on any unmet stock or date condition. Capture prices from inventory rows. Cancel or expire with one guarded state transition and one stock release in the same atomic operation. Test contention using concurrent Worker requests against D1.
