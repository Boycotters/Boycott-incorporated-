# Architecture rules

- Keep Earn ordering in the pure `src/lib/task-ordering.ts` helper, with regression tests run using `bun test src/lib/task-ordering.test.ts`, so partnered pinning and regular rotation share one tested implementation.