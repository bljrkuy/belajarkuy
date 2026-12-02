# BelajarKuy Firestore Security Specification

## 1. Data Invariants
1. Every private user subcollection (`/users/{userId}/documents`, `/knowledgeNodes`, `/aiMemory`, `/tutorSessions`, `/quizzes`, `/schedules`, `/notes`) is strictly accessible only to `request.auth.uid == userId`. Even admins cannot read private learning documents directly from Firestore.
2. PII (`/users/{userId}/private/info`) is strictly isolated from public leaderboard projections (`/leaderboardEntries/{userId}`).
3. Users cannot escalate their own `role` during profile creation or profile updates.
4. Terminal states (`quiz.status == 'completed'`, `report.status == 'resolved'`) cannot be modified by non-admins once finalized.
5. Every string field enforces `.size()` bounds and every document ID path parameter enforces `isValidId()`.
6. All timestamps (`createdAt`, `updatedAt`, `issuedAt`) are validated against `request.time`.

## 2. Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Creating `/users/attackerUid` with `role: 'super_admin'`.
2. **Profile Role Tampering**: Updating `/users/userUid` with `affectedKeys` including `role`.
3. **Ghost Field Shadow Write**: Creating `/users/userUid/documents/doc1` with extra undeclared field `isVerifiedByStaff: true`.
4. **Cross-User Vault Read**: Reading `/users/victimUid/documents/doc1` as `attackerUid`.
5. **Cross-User PII Leak**: Reading `/users/victimUid/private/info` as `attackerUid`.
6. **ID Poisoning**: Writing `/users/userUid/notes/` with a 500-character ID or invalid characters (`../admin`).
7. **Timestamp Forgery**: Creating a document with `createdAt` set to a backdated client timestamp instead of `request.time`.
8. **Immutable Owner Tampering**: Updating a note or schedule to change `uid` to another user.
9. **Terminal Quiz Re-grading**: Updating `/users/userUid/quizzes/q1` after `status == 'completed'` to inflate `score` from 40 to 100.
10. **Unverified Email Spoof**: Writing to protected collections when `request.auth.token.email_verified == false`.
11. **Community Impersonation**: Creating `/communityRooms/math/messages/m1` with `uid: 'otherUserUid'` or `isAiAssistant: true`.
12. **Blanket User Scraping**: Listing `/users` as a non-admin user.
