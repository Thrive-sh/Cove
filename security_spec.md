# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants

1. **Default Deny**: All paths not explicitly matched (`/test/connection` and everything else) are denied read/write access by default.
2. **Private PII Isolation (`/users/{userId}`)**:
   - `email` is PII. Only the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) can read (`get`), create, or update their own `/users/{userId}` document.
   - `list` on `/users` is strictly forbidden (`allow list: if false;`) to prevent user enumeration.
   - `uid` in document data must equal `userId` and `request.auth.uid`, and is immutable after creation.
3. **World Save Ownership (`/worlds/{worldId}`)**:
   - Every world save must have `ownerId == request.auth.uid` and `isValidId(worldId)`.
   - `get`, `update`, and `delete` are restricted strictly to the verified owner (`existing().ownerId == request.auth.uid`).
   - `list` explicitly enforces `resource.data.ownerId == request.auth.uid` (no `get()`/`exists()` inside `allow list`).
   - `ownerId` and `createdAt` are immutable on update; `createdAt` and `updatedAt` must equal `request.time`.
   - Strict schema validation (`hasAll` + `hasOnly` + type + string `.size()` + numeric bounds) prevents shadow fields and resource exhaustion.

## 2. The "Dirty Dozen" Payloads (Must All Return `PERMISSION_DENIED`)

1. Unauthenticated read/write to `/users/user_1` or `/worlds/world_1`.
2. Authenticated user with `email_verified: false` creating `/users/user_1`.
3. User A attempting to `get` `/users/user_b` (PII leak test).
4. User A attempting to `list` `/users` collection.
5. User A creating `/users/user_a` with mismatched `uid: "user_b"` (identity spoofing).
6. User A creating `/users/user_a` with an extra shadow field `{ isAdmin: true }` (shadow field injection).
7. User A creating `/worlds/invalid id with spaces!` (path variable poisoning).
8. User A creating `/worlds/world_1` with `ownerId: "user_b"` (ownership spoofing).
9. User A creating `/worlds/world_1` with a 500-char `cityName` (resource exhaustion).
10. User A updating `/worlds/world_1` to change `ownerId` or `createdAt` (immutable field tampering).
11. User A updating `/worlds/world_1` with a client-forged `updatedAt` != `request.time`.
12. User A running `list` on `/worlds` without filtering `ownerId == request.auth.uid`.
