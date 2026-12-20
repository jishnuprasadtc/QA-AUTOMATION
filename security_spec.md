# Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: `/users/{userId}` holds private PII (`email`, `alertEmail`) and can ONLY be read by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) or the verified bootstrap admin (`tcjishnuprasad@gmail.com`), and written only by the owner. No blanket `isSignedIn()` reads exist anywhere.
2. **Master Gate Relational Sync**: Every subcollection document under `/users/{userId}/redmineIssues/{issueId}`, `/users/{userId}/mediaUploads/{uploadId}`, `/users/{userId}/workspace/{docId}`, `/users/{userId}/savedTestWork/{docId}`, `/users/{userId}/aiLabRecords/{recordId}`, `/users/{userId}/qaHub/{docId}`, `/users/{userId}/testSuites/{suiteId}`, `/users/{userId}/testRuns/{runId}`, and `/users/{userId}/defects/{defectId}` requires the parent `/users/{userId}` document to exist via `exists(...)` on writes.
3. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, `id`, and `createdAt` can NEVER be modified after creation. `createdAt` on create and `updatedAt` on create/update must equal `request.time`. Owners cannot self-approve `signOffStatus` on `testSuites`; only verified Senior QA Admins (`isAdmin()`) may update `signOffStatus`, `seniorComments`, `reviewedBy`, and `reviewedAt`.
4. **Strict Key & Volumetric Bounds**: All create payloads must match exact required/allowed keys (`hasAll` + `hasOnly`), all updates must use Action-Based `affectedKeys().hasOnly(...)`, all strings enforce `.size()` bounds matching `firebase-blueprint.json`, optional URLs must be empty or `https?://`, and all lists enforce `.size() <= MAX` plus first-element type validation.
5. **Path Variable Hardening**: Every single-document `get`, `create`, `update`, and `delete` enforces `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), while `list` enforces `(isOwner(userId) || isAdmin()) && resource.data.ownerId == userId` on reviewable subcollections (`testSuites`, `testRuns`, `defects`) and `isOwner(userId) && resource.data.ownerId == request.auth.uid` on private subcollections.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read on User PII**: `GET /users/uid_alice` with `auth = null`.
2. **Cross-User PII Read**: `GET /users/uid_alice` authenticated as `uid_bob` (verified).
3. **Unverified Email Write**: `CREATE /users/uid_alice` with `auth.uid = 'uid_alice'` and `email_verified = false`.
4. **Shadow Ghost Field Injection on Create**: `CREATE /users/uid_alice/redmineIssues/rm-1` adding `"isAdmin": true`.
5. **Identity Spoofing (`ownerId` Mismatch)**: `CREATE /users/uid_alice/redmineIssues/rm-1` as `uid_alice` with `"ownerId": "uid_bob"`.
6. **Orphaned Subcollection Write (Missing Parent User Doc)**: `CREATE /users/uid_alice/redmineIssues/rm-1` when `/users/uid_alice` does not exist.
7. **ID Poisoning**: `CREATE /users/uid_alice/redmineIssues/../../../evil` or a 200-char ID.
8. **Client-Spoofed Timestamp**: `CREATE /users/uid_alice/redmineIssues/rm-1` with client-supplied `createdAt` != `request.time`.
9. **Immutable Field Tampering on Update**: `UPDATE /users/uid_alice/redmineIssues/rm-1` changing `createdAt` or `ownerId`.
10. **Value Poisoning on Whitelisted Field**: `UPDATE /users/uid_alice/redmineIssues/rm-1` setting `percentage: 999` or `status: "hacked"` or a 5,000-char `title`.
11. **Oversized Array / Denial-of-Wallet**: `CREATE /users/uid_alice/mediaUploads/up-1` with `files` having 25 entries (> 20) or `files[0]` being a number instead of a map.
12. **Unauthorized Collection Scrape**: `LIST /users/uid_alice/redmineIssues` authenticated as `uid_bob`.
