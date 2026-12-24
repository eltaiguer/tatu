# Architecture decision records

Each file records one significant decision: the context, what was decided, and
what it costs. ADRs are kept even after they are superseded, so the history
stays readable. For how the system works today, see
[`../architecture.md`](../architecture.md).

## Index

| ADR                                                | Title                                                                 | Status                                                                                                                                                                 | Date       |
| -------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| [0001](0001-ai-spending-insights.md)               | AI-powered spending insights                                          | Accepted. Partially superseded by [0002](0002-insights-integral-view.md)                                                                                               | 2026-07-22 |
| [0002](0002-insights-integral-view.md)             | Insights: integral (all-time) view instead of per-period              | Accepted                                                                                                                                                               | 2026-07-24 |
| [0003](0003-repository-port-and-partial-writes.md) | Repository port, one mutation module, and "screen mirrors database"   | Proposed                                                                                                                                                               | 2026-10-04 |
| [0004](0004-sentry-error-reporting.md)             | Report client errors to Sentry, scrubbed in the browser               | Proposed                                                                                                                                                               | 2026-10-04 |
| [0005](0005-household-flag.md)                     | Household expenses as a yes/no flag beside the category               | Proposed. Partially superseded by [0006](0006-separate-household-scope.md), [0007](0007-simplify-household-flag.md), [0008](0008-resumen-year-month-hogar-personal.md) | 2026-11-08 |
| [0006](0006-separate-household-scope.md)           | A separate "apply to" for the household choice in the edit dialog     | Proposed. Partially superseded by [0007](0007-simplify-household-flag.md)                                                                                              | 2026-11-15 |
| [0007](0007-simplify-household-flag.md)            | Simplify the household flag to Hogar / No and one "remember" checkbox | Accepted                                                                                                                                                               | 2026-11-16 |
| [0008](0008-resumen-year-month-hogar-personal.md)  | Resumen by year and month, with Hogar and Personal side by side       | Accepted                                                                                                                                                               | 2026-12-23 |
| [0009](0009-gastos-page.md)                        | Resumen and Movimientos as two tabs of one Gastos page                | Accepted                                                                                                                                                               | 2026-12-24 |

ADR-0002 replaced 0001's per-period navigation, per-period cache key and
`deltaVsPriorPeriod`. ADR-0001's client-side BYO-key pattern, its model choice
and its rule that the model narrates numbers but never computes them still
stand.

## Adding an ADR

1. Copy [`template.md`](template.md) to `<NNNN>-<short-kebab-title>.md`, using the
   next free number with four digits (the next one is `0010`).
2. Fill in every section. Start with status `Proposed` and change it to
   `Accepted` when the change merges.
3. Add a row to the index above in the same PR.
4. Don't rewrite an accepted ADR to reflect a new decision. Write a new ADR,
   then mark the old one `Superseded by NNNN` (or `Partially superseded by
NNNN`, saying which parts) in both its Status section and this index.
   Correcting a factual error in an ADR is fine; note the correction in its
   Status section, as ADR-0001 does.

Statuses: `Proposed`, `Accepted`, `Rejected`, `Deprecated`,
`Superseded by NNNN`, `Partially superseded by NNNN`.
