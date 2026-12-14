# Security Specification — MILLIY TEST MOCK

## 1. Data Invariants
1. **Default-Deny Architecture**: All 13 Firestore collections deny public and unauthenticated access by default. Only verified administrators (`email_verified == true` and listed in `/admins/{uid}` or primary owner email) may access admin collections directly from client SDK; all candidate exam workflows run strictly through authenticated server API endpoints using the Firebase Admin SDK and HTTP-only signed session cookies.
2. **Answer Key Isolation**: `questionBank` (containing `correctOptionId`, `correctMatches`, `acceptedAnswers`) and `accessCodes` (`codeHash`) are strictly inaccessible to non-admin clients (`allow read, write: if false` for non-admins).
3. **Immutable Audit Logs**: `auditLogs` can never be updated or deleted by any client (`allow update, delete: if false`).
4. **Attempt Terminal State Locking**: Once an `attempt` reaches `completed`, `auto_terminated`, or `time_expired`, no non-admin client may modify it.
5. **PII & Result Isolation**: Candidate rosters, answers, and results cannot be listed or scraped by unauthenticated or non-admin clients.

## 2. "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/questionBank/q1` (attempts to steal answer keys).
2. Unauthenticated list on `/accessCodes` (attempts to enumerate access codes).
3. Unauthenticated or non-admin write to `/admins/hackerUid` (privilege escalation).
4. Spoofed admin email with `email_verified: false` attempting read on `/candidates`.
5. Oversized ID injection (`1500`-char document ID) on `/exams/{examId}`.
6. Shadow field injection (`isVerified: true` or `extra: 1`) on `/systemSettings/global` update.
7. Non-admin client attempting direct `create` on `/results/MTM-FAKE-1`.
8. Non-admin client attempting `update` on `/essayEvaluations/att1` to inflate `finalTotalScore`.
9. Client attempting to `update` or `delete` `/auditLogs/log1`.
10. Client sending forged `createdAt` timestamp not equal to `request.time`.
11. Unauthenticated `list` query on `/attempts` to scrape active sessions.
12. Invalid data type injection (e.g., `durationMinutes: "hack"` or 50KB `title`) on `/exams/ex1`.
