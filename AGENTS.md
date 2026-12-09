# Architecture rules

- Keep user-facing task priority in `src/lib/task-ordering.ts`, tested with `bun test src/lib/task-ordering.test.ts`; pin partners before list limits, preserve each screen's regular-task rotation interval and keep survey ordering stable.
- Task answer keys and survey questions stay server-side (`task_challenges`, `survey_bank`); payouts require server-written `task_verifications`, so clients can never self-certify a pass.
- All AI calls go through `ai-service` with JWT-derived identity and admin-gated actions; never trust a `userId` in the request body.
