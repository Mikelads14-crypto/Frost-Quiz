# FrostQuiz Security Specification (Phase 0)

## 1. Data Invariants
1. **User Profile PII Isolation**: `/users/{userId}` contains private email and profile info. Only the authenticated owner (`request.auth.uid == userId`) can read or write their own profile.
2. **Quiz Ownership & Public Published Read**: `/quizzes/{quizId}` belongs strictly to `ownerId == request.auth.uid`. Creators can list only their own quizzes (`resource.data.ownerId == request.auth.uid`). Single-document `get` is permitted for published quizzes so link holders can view an exam, while `list` is never opened globally.
3. **Submission Master Gate**: `/quizzes/{quizId}/submissions/{submissionId}` requires the parent `/quizzes/{quizId}` document to exist. Only the quiz creator (`parent.ownerId == request.auth.uid`) can list, grade/update, or delete submissions. Public candidates can create validated submissions only when the parent quiz exists and is `published`, with strict payload/size validation and `createdAt == request.time`.
4. **Frost AI Chat Privacy**: `/users/{userId}/frostChats/{chatId}` is strictly isolated to `request.auth.uid == userId`.
5. **Quiz Share Link Lookup**: `/quizLinks/{code}` stores only non-PII (`code`, `quizId`, `ownerId`) and requires parent quiz ownership for creation/update/delete; `list` is disabled (`false`) to prevent enumeration.
6. **Live Proctoring Sessions & WebRTC Signaling**: `/liveSessions/{sessionId}` enforces parent quiz existence (`status == 'published'` and `ownerId == parent.ownerId`), forbids blanket `list` except for `ownerId == request.auth.uid`, and separates creator command updates from candidate telemetry updates via `affectedKeys().hasOnly(...)`. Its `/rtcSignals/{signalId}` subcollection restricts document IDs to four deterministic signaling slots (`creator_face`, `candidate_face`, `creator_screen`, `candidate_screen`), disables `list`, requires parent session existence, and strictly separates creator (`request`/`answer`) vs candidate (`offer`/`stopped`) writes.
7. **Temporal & Structural Integrity**: All `createdAt` / `updatedAt` timestamps must match `request.time`, all string fields have strict `.size()` limits, all list fields have strict `.size()` limits, and all updates use action-based `affectedKeys().hasOnly(...)` guards wrapped in `isValid[Entity](incoming())`.
8. **Persistent AI Memory Isolation**: `/users/{userId}/frostMemory/{memoryId}` is restricted to a single deterministic slot (`memoryId == 'profile'`) owned strictly by `request.auth.uid == userId`. `list` is disabled (`false`), `entries` is strictly bounded to `<= 120` map items, `createdAt`/`userId`/`id` are immutable, and deleting a chat thread never removes the memory document.

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection on Profile Create**: Adding `isAdmin: true` to `/users/{uid}` -> Must fail (`keys().hasOnly(...)`).
2. **Cross-User Profile Read**: User B calling `get('/users/userA')` -> Must fail (`isOwner(userId)`).
3. **Quiz Owner Spoofing**: User B creating `/quizzes/q1` with `ownerId: 'userA'` -> Must fail (`data.ownerId == request.auth.uid`).
4. **Blanket Quiz Scraping**: User B calling `list('/quizzes')` without owner filter -> Must fail (`resource.data.ownerId == request.auth.uid`).
5. **Quiz ID Poisoning**: Creating `/quizzes/<500-char-junk>` -> Must fail (`isValidId(quizId)`).
6. **Immutable `createdAt` Tampering**: Updating quiz `createdAt` -> Must fail (`incoming().createdAt == existing().createdAt`).
7. **Timestamp Forgery**: Setting `updatedAt` to a past timestamp -> Must fail (`incoming().updatedAt == request.time`).
8. **Orphaned Submission**: Creating `/quizzes/nonexistent/submissions/s1` -> Must fail (`exists(parent)`).
9. **Unauthorized Grade Tampering**: Candidate updating `score` or `passed` on `/quizzes/q1/submissions/s1` -> Must fail (only quiz owner can update grades).
10. **Value Poisoning on Grade Update**: Sending `score: "100"` (string instead of number) on update -> Must fail (`isValidSubmission(incoming())`).
11. **Oversized Array Denial-of-Wallet**: Sending 500 questions in a single quiz write -> Must fail (`data.questions.size() <= 200`).
12. **Cross-User Frost AI History Read**: User B listing `/users/userA/frostChats` -> Must fail (`isOwner(userId)`).
