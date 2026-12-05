# NEXORA Security Specification (Phase 0: Payload-First Security TDD)

## 1. Core Data Invariants
1. **Identity Integrity**: Every user-authored record (`posts`, `videos`, `products`, `liveStreams`, `hubItems`, `reports`) must bind `authorId` / `creatorId` / `sellerId` / `hostId` / `reporterId` strictly to `request.auth.uid` on creation and preserve immutability on update.
2. **PII Isolation**: Email addresses, phone numbers, and private privacy preferences reside strictly in `users/{userId}/private/info` and are readable/writable only by the owner or verified administrators.
3. **Zero Privilege Escalation**: Regular users cannot create or update `isVerified: true`, `isSuspended: true`, `admins/{uid}`, or `platformConfig/{id}`.
4. **Financial Ledger Integrity**: Users cannot directly inflate `wallets/{userId}.availableCents` or forge completed payment transactions from client writes; payment status transitions require verified provider confirmation or admin governance.
5. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`.
6. **Master Gate & Room Isolation**: Conversation messages and stream bans enforce parent room existence (`exists()` / `get()`) and membership (`request.auth.uid in memberIds` or `hostId == request.auth.uid`).
7. **ID Poisoning & Payload Limits**: All document ID path parameters are validated with `isValidId()` (`^[a-zA-Z0-9_\-]+$`, max 128 chars), and all strings/arrays have explicit max size constraints.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Shadow Verification Injection**: Creating `users/{uid}` with `isVerified: true` as a standard user.
2. **Admin Registry Spoofing**: Writing `admins/{uid}` from a non-admin account.
3. **Email Spoof Admin Escalation**: Accessing admin endpoints with matching email when `request.auth.token.email_verified == false`.
4. **PII Cross-Read**: Reading `users/{otherUid}/private/info` as a non-owner non-admin user.
5. **Author Spoofing on Post**: Creating `posts/{postId}` with `authorId != request.auth.uid`.
6. **Ghost Field Injection on Post Update**: Updating `posts/{postId}` with extra field `isPinnedByAdmin: true`.
7. **Immutable Field Tampering**: Updating `posts/{postId}` while altering `createdAt` or `authorId`.
8. **Timestamp Forgery**: Creating a post with a client-backdated `createdAt` (`!= request.time`).
9. **Unauthorized Chat Eavesdropping**: Listing or reading `conversations/{convId}/messages` when `request.auth.uid` is not in `memberIds`.
10. **Wallet Balance Tampering**: Updating `wallets/{uid}` with `availableCents: 9999999` directly from the client.
11. **ID Poisoning / Oversized Payload**: Creating a document with a 500-char ID or 100KB `text` field exceeding schema limits.
12. **Blanket Query Scraping**: Querying `conversations`, `notifications`, or `orders` without scoping to the authenticated user's UID.
