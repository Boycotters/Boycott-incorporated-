# Architecture rules

- Keep user-facing task priority in `src/lib/task-ordering.ts`, tested with `bun test src/lib/task-ordering.test.ts`; pin partners before list limits, preserve each screen's regular-task rotation interval and keep survey ordering stable.