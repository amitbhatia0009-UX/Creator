# Security Specification — Cadence Cut

## 1. Data Invariants
- All user records live strictly under `/users/{userId}/...` where `{userId}` MUST equal `request.auth.uid`.
- Every document carries an immutable `ownerId` equal to `request.auth.uid`.
- PII (`email`, `displayName`, `photoURL`) resides exclusively in `/users/{userId}/profile/{docId}` and is unreadable by any other user.
- Document IDs are strictly validated with `^[a-zA-Z0-9_\-]+$` and bounded to `<= 128` chars.
- Timestamps (`createdAt`, `updatedAt`) MUST equal `request.time` on creation/update; `createdAt` is immutable on update.
- `platforms` array on reels is strictly bounded to `<= 7` items and checked against the explicit allowlist `['facebook', 'mojo', 'instagram', 'youtube', 'tiktok', 'linkedin', 'snapchat']`.
- `captions` array on reels is strictly bounded to `<= 40` items.
- Reel status follows explicit values `['draft', 'pending_approval', 'approved', 'published']`, and `approvalGranted` MUST be `true` when transitioning to `approved` or `published`.
- Once a reel reaches terminal state `published`, its core media/schedule/approval state cannot be rewritten by client mutations (only metric updates? Actually keep published reels locked against status regression and content alteration).
- Write operations require `request.auth.token.email_verified == true`.

## 2. The Dirty Dozen Adversarial Payloads
1. **Cross-user read**: User B attempts `get` on `/users/userA/reels/reel1` -> `PERMISSION_DENIED`.
2. **Cross-user list**: User B attempts `list` on `/users/userA/projects` -> `PERMISSION_DENIED`.
3. **Owner spoofing**: User A creates a reel with `ownerId: "userB"` -> `PERMISSION_DENIED`.
4. **Shadow field injection**: User A creates a reel with extra field `isVerified: true` -> `PERMISSION_DENIED`.
5. **Unverified email write**: User with `email_verified: false` attempts to create a project -> `PERMISSION_DENIED`.
6. **ID poisoning**: User A creates a reel with ID containing spaces/1KB junk -> `PERMISSION_DENIED`.
7. **Timestamp spoofing**: User A creates a reel with client-supplied past `createdAt` -> `PERMISSION_DENIED`.
8. **Unapproved publish bypass**: User A updates a reel to `status: "published"` with `approvalGranted: false` -> `PERMISSION_DENIED`.
9. **Terminal state mutation**: User A attempts to change a `published` reel back to `draft` -> `PERMISSION_DENIED`.
10. **Platform allowlist bypass**: User A creates a reel with `platforms: ["unknown_network"]` -> `PERMISSION_DENIED`.
11. **Oversized caption payload**: User A injects a 5000-character hook or 60 caption items -> `PERMISSION_DENIED`.
12. **Immutable ownerId hijack**: User A updates an existing project changing `ownerId` -> `PERMISSION_DENIED`.
