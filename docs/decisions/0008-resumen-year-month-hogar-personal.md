# ADR-0008: Resumen by year and month, with Hogar and Personal side by side

## Status

Accepted (the owner decided it in #315). Partially supersedes [0005](0005-household-flag.md): Resumen's
Todo / Hogar mode ("Implemented in step 6 of #251", `/?hogar=si` on Resumen)
and #285's "Un mes típico del hogar" card. Insights' Hogar mode (0005, step 8)
is unchanged.

## Date

2026-12-23

## Context

Asked what Resumen is for (2026-12-23), the owner said: "a top-level view of my
expenses", "monthly average by hogar/personal, and categories", and, for
reviewing the household with their partner, "monthly and yearly"
([#315](https://github.com/eltaiguer/tatu/issues/315)). Today's Resumen
answers none of these directly: one month as a sentence wrapped in notes, four
different periods on one screen (the hero's month, all history for the donut
and merchants, the last 12 months for "Mes a mes", each account card's own
span), and a Todo / Hogar mode that swaps the whole page, so Hogar and the rest
are never seen together. A throwaway prototype (commit 41a5627) was reviewed by
the owner before this decision.

## Decision

- **One period at a time.** Resumen reads a year (Año, the default) or a month
  (Mes), stepped over the imported data and kept in the URL as
  `?periodo=YYYY` / `?periodo=YYYY-MM` on `/` (REPLACE; no parameter = the
  year of the newest complete month, else of the newest month with a counted
  row). Every figure covers that period, except the "Sin categoría" nudge (all
  history, #278) and the rate line.
- **Hogar and Personal side by side.** The period's counted expenses are shown
  as two parts: Hogar = the household expenses (`householdExpenses`,
  `resolveHousehold`, unchanged from ADR-0005 / ADR-0007) and Personal = every
  other counted expense, Sin categoría included (the page says so). Income,
  transfers and ignored rows are in neither. "Personal" is the page's name for
  "not household": nothing new is stored, the flag stays Hogar / No, and no row
  ever has to be answered "personal". That is why this does not reopen
  ADR-0005's rejected "Household / personal as two named values", which was
  about storing and choosing a second value.
- **The reference is the mes típico**: the median of complete months
  (`completeMonths`, #293), a complete month without that spend counting as
  $0. Año: the year's complete months; Mes: up to 12 complete months before
  it. The total, Hogar, Personal and each category have their own median —
  Hogar's equals today's "Un mes típico del hogar" over the same months, and a
  category's equals "Qué cambió"'s when the baseline is the same three months.
  Medians don't add up: shares and bars come from totals, and only summed
  figures open rows. Before any complete month there is no mes típico and no
  comparison, only totals; an incomplete month is never compared. Changes
  under US$ 10 read "≈ como siempre" (the floor `categoryChanges` uses).
- **Every summed figure opens exactly its rows.** Personal figures open
  Transacciones with a new Hogar filter value, `not_household` (`?hogar=no`).
- **The category `personal` is relabelled "Cuidado personal"** (label only),
  so the page never shows a "Personal" category inside the Personal part. A
  built-in override that saved the old label follows the new one, as past
  default colours do.
- **Removed from Resumen**: the Todo / Hogar mode and `/?hogar=si` there (a
  stale link shows the default Resumen; no redirect), the hero sentence and its
  notes, the "Qué cambió" card (`categoryChanges` stays: Insights' input), the
  recent movements, the account cards, the currency split, the donut, "Gasto
  por mes" and "Un mes típico del hogar". **Kept**: the rate and home-currency
  line (#276), "Mayores comercios" (now of the period), income and savings,
  the "Sin categoría" nudge with its Revisión entry (#278), the missing
  statement line with "Importar extracto" (#293), the empty states.

## Alternatives considered

### Keep the Todo / Hogar mode

Hogar and the rest are never on screen together, which is the comparison the
owner reviews with their partner; the mode also doubled every card and test.

### The plain average (the prototype)

One unusual month (a trip, a yearly insurance) moves a mean for the whole
year; the owner chose the median, the "mes típico" Insights and "Un mes típico
del hogar" already use.

### A provisional average before any complete month (the prototype)

A month with a missing statement reads as a cheap month; #293's rule is to
compare complete months only. Totals are honest without it.

### The headline as the sum of the category medians, or as the median month's split

The sum of medians is not any month's spend and drifts low when categories
alternate; the median month's split makes Hogar disagree with "Un mes típico
del hogar" and Insights.

### The 3-month contiguous baseline of "Qué cambió" for Mes

It detects a spike against the last few months; a typical month needs more
months. Both use the same median and the same floor and agree when the months
are the same; they can differ otherwise (Insights keeps its baseline).

### Personal without a drill-through

Breaks "every number opens its rows", the rule that makes Resumen's numbers
checkable.

## Consequences

- Resumen's code is one memo (`buildSpendOverview`) plus small components;
  the Hogar cut, the hero, the donut and "Mes a mes"' Hogar variants are gone,
  with their tests.
- Transacciones' Hogar filter has three values (`all`, `household`,
  `not_household`); `?hogar=no` shows a removable "Personal" chip and the
  strip "Gastos personales".
- Bookmarks of `/?hogar=si` open Resumen without the mode.
- Resumen (Mes) and Insights (`categoryChanges`) can show different medians
  for one category when more than three complete months exist.
- No schema change.
