# Editx Firestore Security Specification

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, or updated by the verified authenticated user whose `request.auth.uid == userId`.
2. A `VideoProject` document at `/users/{userId}/projects/{projectId}` can only exist under a valid parent `/users/{userId}` document and can only be read, created, updated, or deleted by the verified owner (`request.auth.uid == userId` and `ownerId == request.auth.uid`).
3. `createdAt` and `ownerId` / `uid` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. All strings have explicit `.size()` upper bounds, `clips` array is bounded (`<= 100`), and document IDs match `^[a-zA-Z0-9_\\-]+$` (`<= 128`).

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read or write on `/users/{userId}/projects/{projectId}`.
2. Authenticated user reading another user's `/users/{otherId}` profile (PII leak).
3. Authenticated user creating `/users/{userId}` with `email_verified: false`.
4. Authenticated user creating `/users/{userId}/projects/{projectId}` with `ownerId` set to another UID (identity spoofing).
5. Creating a project with an extra ghost field (`isAdmin: true`) — rejected by `hasOnly(...)`.
6. Creating a project with an oversized ID (> 128 chars or invalid chars like `../admin`).
7. Creating a project with a client-forged `createdAt` timestamp not equal to `request.time`.
8. Updating a project to change `ownerId` or `createdAt`.
9. Updating a project with an extra undeclared field (`shadowFlag: true`) — rejected by `affectedKeys().hasOnly(...)`.
10. Creating a project with `title` > 100 chars or `scriptText` > 5000 chars.
11. Creating a project with invalid `aspectRatio` (`"21:9"`).
12. Creating a project with `clips` > 100 entries or non-map elements.
