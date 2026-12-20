# 4Sving Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Owner-Only Profile & PII Isolation**: `/users/{userId}` can ONLY be read or written by the verified authenticated user whose `request.auth.uid == userId`. No cross-user reads or list queries are allowed.
2. **Master Gate Basket Ownership**: `/users/{userId}/baskets/{basketId}` requires parent `/users/{userId}` existence via `exists()` on create/update, `ownerId == userId == request.auth.uid`, and enforces terminal locking when `status == 'completed'`.
3. **Shared Price Pool Integrity**: `/pricePool/{entryId}` stores zero PII, enforces `resource.data.isPublic == true` on `list` and `get`, mandates `ownerId == request.auth.uid` and `email_verified == true` on writes, and restricts `update`/`delete` strictly to the entry owner.
4. **Temporal & Volumetric Integrity**: All `createdAt`/`updatedAt` timestamps must match `request.time`; all IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars); all strings and arrays enforce strict upper bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Identity Spoofing (Basket)**: User A tries to create `/users/userA/baskets/b1` with `ownerId: "userB"`.
2. **Cross-Tenant PII Read**: User B tries to `get` `/users/userA`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` tries to create a `/pricePool/e1` entry.
4. **Shadow Ghost Field**: User A tries to create `/users/userA` with an extra `isAdmin: true` field.
5. **ID Poisoning**: User A tries to create `/pricePool/$$$invalid..id` with illegal path characters.
6. **Array Overflow**: User A tries to write 20 `customPlatforms` (limit is 15) or 70 `items` (limit is 60).
7. **Timestamp Forgery**: User A creates `/pricePool/e1` with a client-supplied `createdAt` in the past instead of `request.time`.
8. **Negative / Zero Price Poisoning**: User A writes `price: -50` or `packageSize: 0` in `/pricePool/e1`.
9. **Immutable Owner Tampering**: User A tries to update `ownerId` or `createdAt` on an existing `/pricePool/e1`.
10. **Terminal State Violation**: User A attempts to modify a basket whose `status` is already `'completed'`.
11. **Value Poisoning on Allowed Key**: User A updates `price` on `/pricePool/e1` to a string `"free"` instead of a number.
12. **Blanket Unfiltered List Scrape**: User attempts to list `/pricePool` without `where('isPublic', '==', true)` or tries to list `/users`.
