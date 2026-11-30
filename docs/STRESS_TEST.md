# Stress test

`npm run test:stress` (script: `stress/run.mjs`) runs against the **local** Supabase stack only. It refuses any API URL that isn't `127.0.0.1`, so it can't touch the hosted project or use paid quota.

## What it does

1. Seeds 40 households × 4 members (owner, adult, teen, child) with 300 tasks, 100 events, 200 shopping items and 500 chat messages each, plus one household with 20,000 extra tasks (about 64,000 rows in total).
2. Runs concurrent virtual users through a realistic mix of calls: dashboard, open tasks, month of events, list items, latest chat page, activity feed, adding tasks and items, and sending messages. Child accounts try writes they aren't allowed to do.
3. Mid-load, every user tries to read another household's tasks and messages.
4. Correctness checks under concurrency:
   - 20 people accept the same invite code at once
   - 20 people open the household chat at once
   - one person sends 75 messages at once
   - every member completes the same task at once
5. Checks query plans and timings on the 20,000-task household as a signed-in member.
6. Deletes all test data.

Tune with `STRESS_HOUSEHOLDS`, `STRESS_VUS`, `STRESS_ITERATIONS`, `STRESS_BIG_TASKS` and `STRESS_P95_MS`.

## Results (30 Nov 2026, 4-core build machine running the whole stack and the load generator)

### Before the RLS optimisation (migration 6)

| Concurrent users | Throughput | Read p95 | Open-tasks query (20k household) | Dashboard |
| --- | --- | --- | --- | --- |
| 10 | 122 req/s | 240 ms | 185 ms | 214 ms |
| 60 | 222 req/s | 665 ms | n/a | n/a |

The cause was the row-level security policies calling a membership function for every row. Migration 6 rewrites them to look up the caller's households once per query. The access rules are unchanged, and all 101 database tests still pass.

### After

| Concurrent users | Requests | Throughput | Read p95 | Errors | Cross-household leaks |
| --- | --- | --- | --- | --- | --- |
| 10 | 2,190 | 643 req/s | 31 ms | 0 | 0 |
| 60 | 12,690 | 659 req/s | 239 ms | 0 | 0 |
| 150 | 31,725 | 604 req/s | 733 ms | 0 | 0 |

Query plans as a member of the 20,000-task household: open tasks 7–22 ms, dashboard 7–10 ms, latest chat page about 2 ms.

All concurrency checks passed:
- **Invite code:** 20 people accepted the same code at once, and exactly 1 succeeded.
- **Household chat:** 20 people opened it at once, and exactly 1 chat was created.
- **Message flood:** 75 messages were sent at once, about 60 were accepted and the rest were rate-limited.
- **Task completion:** every member completed the same task at once, and it stayed consistent.

Throughput levels off at about 650 requests per second because the one 4-core machine runs Postgres, the API gateway and the load generator together. Hosted Supabase runs the database on its own machine. Treat these numbers as a lower bound for that environment, not a measurement of it.
