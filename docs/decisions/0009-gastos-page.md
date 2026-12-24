# ADR-0009: Resumen and Movimientos as two tabs of one Gastos page

## Status

Accepted

## Date

2026-12-24

## Context

Tatu had two sidebar entries over the same rows: Resumen (`/`, the overview of
a year or a month) and Transacciones (`/transacciones`, the rows themselves).
The owner found the app disjointed and asked for Toggl Track's information
architecture: one place per question, with an overview and its detail as tabs
of the same page (epic #318). Answering "where did my money go" usually means
reading the overview and then the rows behind it, for the same period.

## Decision

One sidebar entry, Gastos, opens a page whose header band holds the title
"Gastos" and two tabs: Resumen (the `overview` view, `/`) and Movimientos (the
`transactions` view, `/transacciones`). Paths, query parameters and `View` ids
do not change, so every old link and bookmark still works. Switching tabs
carries the period and nothing else: Resumen's shown year or month becomes
Movimientos' period (`toUrlPeriod`), and Movimientos' period becomes Resumen's
when it is exactly one month or one calendar year (`fromUrlPeriod`), else
Resumen opens on its default. Tab switches are PUSH navigations, so Back
returns to the other tab; Insights' Todos / Hogar tabs stay REPLACE because
they are modes of one page. The review mode keeps its own header.

## Alternatives considered

### Two sidebar entries, restyled

What unit 1 shipped. It keeps the split the owner called disjointed: the
period chosen on one page is lost on the other.

### One route with a tab parameter (`/gastos?tab=movimientos`)

Cleaner URLs, but it breaks every saved link and every drill-through built on
`filterToSearch`, for no gain the user can see.

### Carry all filters across the tabs

Resumen has no category, account or amount filters to receive them, and
carrying them back and forth would make the Resumen numbers silently depend
on a filter it does not show.

## Consequences

- UI copy calls the rows "Movimientos"; code keeps `transactions`.
- The document titles become "Gastos · Tatú" and "Movimientos · Gastos · Tatú".
- A view-level change now touches both tabs' headers; `PageTabs` gains a
  `replace` choice.
- Later units restyle each tab's body (2b Resumen, 2c Movimientos) without
  touching this structure.
