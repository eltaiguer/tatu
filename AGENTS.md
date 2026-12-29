# AGENTS.md - Tatu Expense Tracker

The canonical, tool-agnostic rules for any coding agent (or human) working in this repo. Tool-specific notes live elsewhere (`CLAUDE.md` imports this file and adds Claude Code specifics); they must not restate or contradict what is here.

## What is this project?

Tatu is a personal finance web app for managing Santander Uruguay bank statements and credit card transactions. It parses CSV exports, auto-categorizes transactions by Uruguayan merchant patterns, and provides dashboards, charts, filtering, and export features. Multi-currency (USD + UYU) with home-currency conversion.

**Core purpose:** Tatu is a "forensic" spending analysis tool, not just a bookkeeping tracker. Every feature — categorization, dashboards, charts, trends — exists to help the user answer the two questions that matter: **Where has my money gone?** and **How can I spend less money?** When designing or evaluating a feature, favor choices that surface insight and actionable patterns over ones that just display data.

The app is fully online — authentication and data persistence require Supabase. There is no offline/localStorage fallback. Deployed on Firebase Hosting.

**Read next:** [`docs/CONTEXT.md`](docs/CONTEXT.md) (glossary Spanish UI ↔ English code, UI copy/voseo guide) · [`docs/architecture.md`](docs/architecture.md) (import/sync flow, categorizer precedence, money conversion, persistence) · [`docs/decisions/`](docs/decisions/README.md) (ADR index + template).

Historical design material (e.g. the 2026-06 redesign handoff, deleted in #129) survives only in git history and is not a source of truth — the code and the docs above are.

## Tech stack

- **Frontend**: React 18 + TypeScript (strict mode) + Vite
- **Styling**: Tailwind CSS 4 + Radix UI primitives + CSS variables for theming
- **State**: Zustand (in-memory, no persist middleware — all persistence is Supabase)
- **Charts**: Recharts
- **Backend**: Supabase (auth + PostgreSQL, required — app won't function without it)
- **Hosting**: Firebase Hosting
- **Testing**: Vitest + React Testing Library (tests colocated with source)

## Commands

```bash
npm run dev              # Start dev server
npm run build            # tsc + vite build
npm run preview          # Serve the production build
npm run test             # Vitest in watch mode
npm run test:run         # Single test run
npm run test:ui          # Vitest UI
npm run test:coverage    # Vitest with v8 coverage
npm run tdd:watch        # Alias for vitest watch (TDD loop)
npm run tdd:verify       # format:check + check:docs + test:run + lint
npm run test:tz          # Optional: the suite again in Europe/Madrid and America/Los_Angeles
npm run ci:check         # tdd:verify + build (full CI)
npm run check:docs       # Fail if agent-facing docs name repo paths that don't exist
npm run lint             # ESLint (zero warnings enforced)
npm run format           # Prettier --write over the whole repo
npm run format:check     # Prettier --check over the whole repo (Markdown too)
npm run deploy:firebase  # Build + deploy to Firebase
npm run dev:backend      # Local Supabase in Docker: schema + seeded dev user, writes .env.local
npx vitest run <path>    # Run one test file (or a directory)
```

Node 20 (`.nvmrc`). CI runs `tdd:verify` then `build`; `build`'s `tsc` type-checks test files too, so a type error in a test fails CI.

## Project structure

```
src/
  components/              # React UI components
    ui/                    # Radix primitives (shadcn/ui style) + app ones: page-header (the full-width band at the top of every page: title, a `tabs` slot, actions; no subtitle), page-tabs (`PageTabs`: the band's tabs as router links, `aria-current="page"` on the current one, which never navigates; REPLACE by default (Insights' Todos / Hogar), `replace={false}` for Gastos' tabs; `belowActions` keeps the tabs on the band's last row until `xl` (`TABS_BELOW_ACTIONS_CLASS`, shared with the loading skeleton); only a plain click on the current tab is swallowed), panel (Panel: a bordered card with its display-font h2 inside it, then its rows; optional `aside` (muted text after the title, e.g. the period) and `actions` (controls on the header's right) and `headingLevel` (3 for a panel nested under a section, the dev tools); Configuración's sections and Resumen's panels), stat-strip (`StatStrip` + `StatTile` + `StatFigure` / `fitStatFigures`, the one figure and its shared size: figures in one panel, tiles split by hairlines, 2 / 3 / all columns by width, an optional footer; its label is a visually hidden h2; Resumen's figures), section (Section: display-font h2 above a named region, for Categorías), segmented-toggle (a radiogroup), setting-row (`SettingRow`: a settings panel's label + description on the left, the control on the right; `tone="danger"` for the destructive row), dialog / alert-dialog (THE dialog chrome: `DialogHeader` with a hairline below, `DialogBody` the only part that scrolls, `DialogFooter` a bar with the actions on the right and an optional `start` slot (a note or secondary action) on the left; `DialogContent size="default" | "medium" | "wide"`, full-screen below sm; the class strings are shared in `dialog-chrome.tsx`; every dialog but ImportCSV (5b: its dialog still hand-sets its padding in `App.tsx`) and the sheets uses it, never hand-make the chrome), icon-tile, native-select; use-return-focus (dialogs return focus to their opener on close), option-list (arrow keys in popover picker lists)
    GastosTabs.tsx         # The Gastos band's Resumen | Movimientos tabs, carrying the period shown (`services/filters/gastos-tabs.ts`)
    AppSidebar.tsx         # Fixed 220px sidebar: Analizar / Gestionar groups, then pinned at the bottom the theme switch ("Tema oscuro" / "Tema claro", `isDark` + `onToggleTheme`), Ajustes (Configuración) and the user footer; no Importar button
    ImportButton.tsx       # The primary "Importar" button: the Resumen and Movimientos header bands and Configuración › Datos (the "Importar extractos" row)
    Dashboard.tsx          # Resumen view — one period (Año / Mes, `?periodo=`), one memo `buildSpendOverview`; the parts live in `dashboard/`
    dashboard/             # Resumen sub-components: PeriodNav (Año / Mes switch + ‹ › steps), PeriodNotices (the incomplete months, "Importar extracto →"), ResumenStats (the period's figures as one `StatStrip`: Gasto, Mes típico (Año), Hogar | Personal side by side, Ingresos, Balance, the share bar and the "no se suman" line under the tiles; Mes: the total against its mes típico), MonthBars ("Mes a mes": the year's months stacked, the mes típico dashed, a bar opens its month), CategoriesPanel (the "Categorías" panel: owns the Todo · Solo Hogar · Solo Personal toggle in its header) + CategoryTable (its table, given the view), Delta (▲ / ▼ / "≈ como siempre"), SpendNudge (the "Sin categoría" row), TopMerchants + Savings (Año) (bodies of the "Mayores comercios" and "¿Estás ahorrando?" panels, side by side from `lg`; Dashboard owns the panels), MonthButtons (keyboard equivalent of Savings' bars; the Mes a mes bars are buttons themselves), PartialMonthsNote (the months a card leaves out), FxLine (the rate line under the title: `FxChip` + the home-currency switch; read-only without setters), EmptyStates, DrillTarget
    Transactions.tsx       # Movimientos tab (the `transactions` view) — unified filter bar, table, pagination
    transactions/          # Movimientos sub-components + view hooks: FiltersPanel (the "Filtros" popover from md / bottom sheet below, followed by `useMediaQuery`: Cuenta, Tipo, Moneda, Monto, the "movimientos ignorados" toggle, "Limpiar"), secondary-filters (`secondaryFilterChips` = those filters as chips, its length the N; `SECONDARY_FILTERS_CLEARED`; `typePatch` / `householdTogglePatch` = THE Hogar/Ingresos exclusivity rule, never re-derive it), filter-control-class (`filterControlClass`: the look of the Hogar chip, Filtros and Categoría buttons), MonthNav (the period picker; its month grid shows each month's row count (`monthRowCounts`), mutes empty months, marks incomplete ones (`completeMonths`), and its year arrows skip to years with rows), TotalsStrip (a `StatStrip` of Gastos / Hogar / Personal / Ingresos / Balance in the home currency, Resumen's figures over the filtered rows with the household rules passed in, one tile under the Hogar filter; under Gastos the native US$ · $U split when both have expense and, when home ≠ USD, the combined ≈ US$), BulkBar, TransactionsPagination, TransactionRow / TransactionCard (desktop row / mobile card of TransactionTable), RowCategoryPicker (the badge as a popover/sheet trigger, `c` shortcut via `category-shortcut.ts`: `isPlainShortcut(e, key)` = a plain key nobody is typing, DOM or React event; the review mode's `s` uses it too), useCategoryWrites (the inline pick, its Deshacer and "Aplicar a los N similares", per-row stale counter; `toastEdit` / `offerAfterEdit` = the same offer after a dialog `single` save, `supersede` withdraws an old toast, `categorySplits` feeds the ≠), CategorySplitMarker (the ≠ on a split merchant's rows), usePendingRows (the rows with a write in flight), HouseToggle (the Hogar house on both: filled = Hogar, outline = No; `householdLine` (`services/household/household-copy.ts`, with `householdValueLabel` and `followOptionLabel`: THE Hogar copy, never hand-build it) = its value · source, also the edit dialog's "Ahora:" line); useMutationFeedback (error/undo toasts, delete confirm), useRowSelection, useBulkActions (bulk bar: Categorizar via CategoryPicker, No contar / Volver a sugerir, the Deshacer of bulk category writes, Etiquetas dialog state), useExcludeWrites ("No contar" / "Contar": the row's eye button and the bar's No contar, a flag that keeps the category (`setExcludedFromTotals`); its toasts and Deshacer), BulkTagsDialog (Etiquetas: tags-only bulk dialog, owns its draft), ReviewMode (the review mode (#280): the A revisar rows one at a time over a snapshot queue, a row done when the live store no longer flags it; picks through `useCategoryWrites.pickForReview` (no toast; the strip's Aplicar / Deshacer); + `ReviewModeButton`, the table's entry), TransactionsHeader (the page header: count, period picker, export, merchant chip), HouseholdField + useHouseholdDraft (the edit dialog's Hogar group and "Recordar para todos los de …" box, and their draft: picks, what shows, the one `HouseholdWrite` a save carries), useHouseholdWrites (every household write of the view, incl. the dialog's household part (`saveHouseholdDraft`) and the forget's "Deshacer" toast: the row's house, the dialog's choice and rule, the "Aplicar a los N similares" offer; one counter per row so an old toast action or retry never replays a superseded click)
    Insights.tsx           # Insights view — AI-generated spending insights over the user's entire history ("Generar insights" in the first-run state, "Regenerar" in the band; the first line carries the generated date; one Panel per group; a stat strip; the stale notice is Resumen's `Notice`); its Todos tus gastos / Gastos del hogar mode's lookup, generation and errors live per mode in `insights/useInsightsByMode`
    insights/              # Insights sub-components: InsightsStats (the stat strip: Historial / Hallazgos / Sin categoría, the last reusing the cards' review drill via `insightActions`), InsightGroup (one group as a Panel: title, count), InsightRow (one insight as a row: amount, category, drill, Hogar action, an sr-only priority), NoHouseholdState (Hogar mode with no household expense), useInsightsByMode (the cache lookup, running generation and error of each mode — Todos / Hogar — as one record: a generation lands in the mode it started in; staleness derived from the hash of the input a result came from)
    Categories.tsx         # Categorías view — three tabs in the band (`PageTabs` "Qué mostrar", REPLACE; `?ver=reglas` / `?ver=hogar`, read here with `useLocation`): Categorías · Reglas automáticas · Reglas del hogar, one table per tab (only the active one renders); "+ Nueva categoría" / "+ Nueva regla" in the band
    categories/            # Categorías sub-components: CategoryForm (incl. the "Hogar" checkbox), CategoriesTable + CategoryRow (the Categorías table and its row: the house toggle for the category's household default, "Revisar N" on Sin categoría, the "Ver los gastos en …" drill), TablePanel (the tables' shared panel region with an sr-only h2, their classes and `TableHead`, the one header row: a real table from md, a two-line flex-wrap row below it), PatternRulesTable (the rules table; its form sits above the panel, outside it, like the category form, and opens from the band's "Nueva regla" or a row's "Editar"; "Aplicar a los N" per row), use-rule-form (`useRuleForm`: the rule form's ONE owner, called by `Categories.tsx` — open, editing id, draft, generation, the band button's ref; leaving the tab discards it), HouseholdRulesTable (Reglas del hogar table: the merchant rules with their "Desde" date, delete with undo; reads the store's records)
    settings/              # Configuración sub-components: DuplicatesReview ("Buscar posibles duplicados" row + review dialog, #167)
    Settings.tsx           # Configuración view — theme, currency, AI, account, data management (one Panel each, rows are `SettingRow`s); dev panels in panel chrome inside one closed "Herramientas de desarrollo" <details> (DEV builds only); its loading shape is five panels of 1/2/3/2/5 rows (`StateSkeletons`)
    ImportCSV.tsx          # CSV import dialog (Radix Dialog, not a view; App.tsx owns the header "Importar extractos" on the shared chrome, `size="wide"`, ImportCSV renders the `DialogBody` (state, then one closed "Cómo obtener tu extracto CSV" details) and the `DialogFooter` (the summary's buttons, or "Intentar nuevamente")): picks one or several files, hands each one's bytes to importStatement via a required handler, one after the other (stops if the dialog closes), and stays open on a summary: per file its period, counts and "N a revisar", plus a "Revisar N movimientos" link (#202, #275); takes the user's `transactions` as a required prop to count live
    import/                # ImportSummaryPanel: the import dialog's summary body (per-file section: period line, counts, "N a revisar"), `useImportSummary` (its counts and actions, called once by ImportCSV) and `ImportSummaryActions` (Importar otro archivo / Ver movimientos / Revisar N, rendered in the dialog footer), moved out of ImportCSV.tsx
    FxChip.tsx             # The rate as "1 US$ = $U 40,50 (manual) · cambiar", edited inline (accepts a comma)
    CurrencyToggle.tsx     # Home-currency switch (sm in the rate line under Resumen's title)
    TransactionFilters.tsx # Filter bar: search · Categoría · Hogar chip · "Filtros (N)" + removable chips: takes `filters` + `ignoredCount` + `onChange(patch)` + `onDateBoundChange` + `onClearAll`
    TransactionTable.tsx   # Transaction rows, selection, confidence meter, row actions
    EditTransactionDialog.tsx  # Edit modal (`size="wide"`, from md two columns by grid placement (left Nombre · Categoría · Etiquetas, right Aplicar a · Hogar) over a DOM / Tab order that is the phone order (Nombre, Categoría, Aplicar a, Hogar, Etiquetas), never CSS `order`; the header carries "Original: …" with the date, account and amount; the footer's "Dividir…" (`onSplit`, only where `canSplitTx` allows, shared with the row's Dividir) closes the edit, discarding unsaved changes, and opens the split dialog): owns the draft (description, category, tags, apply-scope (its default is derived: `defaultsToAllSimilar` in `services/descriptions/default-scope.ts`), the name field opens with the row's label (`transactionLabel`), Hogar choice via `HouseholdField`) + validation; emits it via one onSave
    SplitTransactionDialog.tsx # Split one transaction into parts (see is_split_parent / split_parent_id)
    ConfirmDialog.tsx      # Shared confirmation modal (AlertDialog on the shared chrome)
    CategoryBadge.tsx      # Category badge with color dot
    CategoryPicker.tsx     # The one category picker body: search, keys, Enter picks the first match; `suggested` lists a category first as "Sugerida", highlighted, and `enterPicksSuggested` makes Enter in an empty search pick it (the review mode); used by the row badge (#279) and the bulk bar (#282); the edit dialog still has its own picker (follow-up)
    ConfidenceBadge.tsx    # 3-bar confidence meter
    Onboarding.tsx         # First-run empty state (no transactions yet)
    EmptyState.tsx         # Generic empty state
    StateSkeletons.tsx     # ViewSkeleton: per-view loading shape (mobile + desktop), announced as a busy role=status; `InsightsBodySkeleton` is also drawn by Insights itself while its cache lookup is pending
    ConnectionLostState.tsx    # Supabase unreachable — retry affordance
    AuthCard.tsx           # Login / signup / password-reset form
    TatuLogo.tsx           # Armadillo-shell SVG brand mark
    ViewErrorBoundary.tsx  # Catches a failed view (e.g. lazy chunk) — reload affordance
    dev/                   # Developer tooling rendered inside Settings:
                           #   CoverageAnalysis, AiCategorizationPreview, AiPatternAnalysis,
                           #   CategorizerEval (agreement of rules / AI with the user's own categorizations)
  hooks/                   # Custom React hooks (extracted from App.tsx)
    useAuthSession.ts      # The signed-in session + sign-in screen state, over the injected AuthPort
    useUserWorkspace.ts    # Binds the workspace store: hydrates on sign-in, exposes prefs + setters + load status
    useTransactionHandlers.ts  # The transaction mutations bound to the signed-in user's repository (thin; one contract without one)
    useTransactionFiltering.ts # The filters as ONE value (URL shape, period included): `filters` + `update(patch)` + `clear()` + `setDateBound`, plus sort + split grouping + pagination around filterTransactions + `monthNav` (newest row, `monthRowCounts`, `completeMonths`) for the month picker
    useHouseholdRules.ts   # The household rules for rendering (useSyncExternalStore over the rules store): re-renders on a merchant rule even when no row was written; useHouseholdRuleRecords = the same rules as records (name, dates), newest first, for the Reglas del hogar list
    useClickOutside.ts     # Dismiss popovers/menus on outside click
    useMediaQuery.ts       # Whether a media query matches, following changes (the Filtros panel's popover / sheet switch)
  services/
    parsers/               # CSV parsing (credit-card, bank-account, auto-detection)
    categorizer/           # Merchant pattern matching + auto-categorization; user-rules.ts: UserRules (the user's overrides + custom patterns as one value, passed to categorizeTransaction — never read by it from the stores; currentUserRules() at the call site) + hasUserRule, THE "a user rule covers this row" gate (AI skips it); `isCategorizedByRule` is distinct from it: the row carries its winning custom pattern's category (transfer inference skips it); rowsRuleWouldChange = THE rows a rule would change (the "Aplicar a los N" count and applyPatternToPast); import-categorization.ts categorizes parsed rows (parsers are pure); eval/agreement.ts scores any engine against the user's confidence-1 rows (user rules withheld = emptyUserRules())
    dedup/                 # import-dedup.ts: content fingerprint + multiset import classification (#57); duplicate-review.ts: groups stored rows from different import runs for the one-off cleanup (#167)
    repository/            # The persistence port (#119): repository.ts (Repository — workspace, transactions (+ loadTransactions for the dev panels), rules, insights cache, resetAll; TransactionPatch: absent = untouched, null = clear), supabase-repository.ts (prod), in-memory-repository.ts (tests: fault injection, hold), batching.ts (≤100-id .in() chunks settled independently, sequential 500-row import inserts)
    auth/                  # The auth port: auth-port.ts (AuthPort: getSession, onAuthChange, signIn/signUp, requestPasswordReset, updatePassword, signOut), supabase-auth.ts (prod), in-memory-auth.ts (tests: accounts, emit/recover events, failOn)
    import/                # import-statement.ts: importStatement = THE import pipeline, one function (decode → parse → categorize → importTransactions: classify, AI enrich, insert, import run, repair); a file it cannot read rejects with a `StatementReadError` (`utils/user-error.ts`), anything else is a save failure; its result also carries `fileRange` / `fileRows` (the whole file); import-review.ts: reviewLink (the `revisar` filter over the files' dates, on their account when they share one) + countReviewRows (counts through `filterTransactions` + `filterToSearch`, never by `result.added`)
    mutations/             # bulk-steps.ts: runs a bulk edit's steps in order (retry resumes the chain); transaction-mutations.ts: every transaction write, once — restoreCategories (an exact category + confidence undo), import, apply-scope + override pair, delete/undo, split/unsplit, bulk edits; screen mirrors database (PartialWriteError + retry of the failed remainder)
    categories/            # category-registry.ts: resolveCategory = THE answer to "what is this category id?" (label, colour, icon, isIgnored, known) for every surface — never re-derive it; isCategoryIgnored is its cheap form for totals; getCategoryDefinitions lists the pickable ones. category-store.ts: custom categories (ids normalized once, on load); category-counts.ts: rows per category
    filters/               # transaction-filter.ts: monthRowCounts = the rows per month that `filterTransactions` would list with the period left out (the month picker's captions); filterTransactions = THE "matches the Movimientos filter" rule over (rows, UrlFilterState), period in UTC — anything that filters (export too) calls it; also periodWithDateBound, groupSplitRows (split parts under their parent); the Hogar filter (`household`, `?hogar=`) takes the household rules (`currentHouseholdRules()`) as an option; url-filters.ts: that state <-> URL query (`revisar=si` = rows `needsCategoryReview` flags; `modo=revisar` = the review mode, only beside it, not a filter) + hasActiveFilters (THE "filtrado" rule: the view, its default period for links, filterToSearch); period-label.ts: a period's Spanish label; resumen-period.ts: Resumen's period (`ResumenPeriod`, Año / Mes) <-> `?periodo=2025` / `?periodo=2025-11` (read and written by `App.tsx`), `toUrlPeriod` (the Movimientos period a figure opens, months 0-based), `resolveResumenPeriod` (anything outside the data reads as the default)
    export/                # CSV/PDF export: writes exactly the rows it is given + cuenta_en_totales and hogar columns (takes the household rules)
    spending/              # spending-rules.ts: THE rule for which rows count (countsAsRow, countsTowardTotals (incl. the row's own "No contar" flag, `excludedFromTotals`), isCountedExpense; sumCountedExpenseByCurrency = counted expense per native currency, TotalsStrip's Gastos line) — never re-derive it
    household/             # household-copy.ts: the Hogar copy (householdValueLabel "Hogar: Sí", householdLine, followOptionLabel); household.ts: resolveHousehold = THE "is this a household expense?" answer (Hogar sí / no: row choice → the user's merchant rule → user's category default → seeded default; split parts ignore merchant rules; ADR-0005) — never re-derive it; householdExpenses = the household rows of a list; sumHouseholdParts = the counted expense split into { hogar, personal } (Movimientos' strip); currentHouseholdRules() = the user's HouseholdRules (category defaults from the category store + merchant rules from household-rules-store.ts, the `household_rules` table; the store keeps the full records — name, dates — for the Reglas del hogar list, and `deleteHouseholdRuleWithSync` / `restoreHouseholdRuleWithSync` write by key, server first), one memoized value; rowsSharingMerchantRule = THE list a merchant rule reaches (`rowsReachedByMerchantKey` is the same by key); isCategoryHousehold / categoryHouseholdChoice (null = back to the seeded default) / canHaveHouseholdDefault (not Sin categoría or Ingresos) serve Categorías
    merchants/             # merchant-key.ts: THE merchant key + label (Mayores comercios, its drill-through, Insights, recurring) — never group by description; `transactionLabel` = THE name a row shows (rename, else `statementLabel`); never use `description` or `getDisplayDescription` as a row's name (the raw text stays only in "Original:", the row's title, search, SplitTransactionDialog, DuplicatesReview, export and dedup) The edit dialog's name field opens with `transactionLabel` (untouched = no name sent); `isOriginalName` = THE "is this typed name the original" rule of the edit write and the dialog's N (the raw text or its clean label; not of `renameOf`, which still treats only the raw text as no rename).
    charts/                # Home-currency aggregation (chart-data.ts: totals, categories, merchants); complete-months.ts = THE "is this month fully imported" rule (completeMonths; monthCoverage says which accounts cover each month); category-changes.ts = Insights' `categoryChanges` + the US$ 10 noise floor (Resumen's Mes changes reuse it); spend-overview.ts = Resumen's numbers (#315, ADR-0008): per month Hogar / Personal (Sin categoría included) / income, completeness from monthCoverage, and the mes típico (median over complete months) of a year and of a month
    currency/              # convert(amount, from, to, rate) + Currency type
    review/                # review-queue.ts: the review mode's pure rules: toHome (THE conversion of the mode: queue order, done total, the card's ≈), buildReviewQueue (ids, biggest home amount first, a snapshot), reviewSuggestion (own low-confidence category, else the votes of confident similar rows)
    suggestions/           # suggestions.ts: category/tag suggestion lists + search filters shared by the edit dialogs
    descriptions/          # Description override management; category-splits.ts: findCategorySplits = THE "merchant split across categories" rule (≠ hint, the dialog's offer), same key as findSimilarTransactions
    transfers/             # Internal transfer detection
    ai/                    # Client-side Claude (BYO API key): categorization/enrichment; claude-client.ts is the only place the SDK is called (complete(), parseModelJson; tests inject a fake ClaudeClient), every failure it understands is an AiError with a kind (ai-error.ts); models.ts is the only place model IDs live; jev-classifier.ts: Jev (TypeSafe, via OpenRouter) category-only classifier, eval panel only for now
    preferences/           # DEFAULT_PREFERENCES (what a user without a prefs row gets)
    insights/              # AI spending insights: deterministic InsightInput builder, prompt, generator, cache (ADR-0001; Hogar mode = `scope: 'hogar'` input, own prompt paragraph + version, own cache row — ADR-0005); insight-actions.ts: THE card actions (the drill + the Hogar action of each card). It maps the card's merchant label to the exact merchant key, never search, and picks the Hogar anchor from the rows a rule reaches. It never touches the input or the cache
    monitoring/            # error-reporting.ts: Sentry init, captureError, scrubbers (ADR-0004)
    supabase/              # Auth, transactions, preferences, overrides, custom patterns, ai_insights + ai_household_insights, import-runs, reset (wipe user data); single-request primitives the Supabase adapters compose; they take the user id, not a session. Only `supabase-repository.ts` and `supabase-auth.ts` import them at runtime (`services/supabase-boundary.test.ts` enforces it, and keeps the `@supabase/*` SDK in here); everything else imports only their types
    firebase.ts            # Firebase config
  App.tsx / main.tsx       # Shell (auth, sync, view switch; takes `auth` + `createRepository` props) / BrowserRouter mount, wires the Supabase adapters into App
  routes.ts                # View <-> URL path + document title
  lazy-views.tsx           # The five views as lazy chunks (retryable, preloadViews)
  router-future.ts         # React Router v7 future flags (app + test routers)
  models/                  # TypeScript interfaces + Category enum
  stores/                  # Zustand stores, in-memory only: transaction-store; workspace-store = the ONE owner of per-user state (hydrateWorkspace / teardownWorkspace / setPreference / endSession / resetWorkspace), loaded through the repository port; workspace-state = whose workspace is loaded (isWorkspaceOwner, checked by every write after an await)
  index.css                # CSS entry (imported by main.tsx): fonts → tailwind → theme
  styles/
    fonts.css              # Google Fonts: Spectral, Hanken Grotesk, JetBrains Mono
    tailwind.css           # Tailwind 4 import + sources
    theme.css              # CSS custom properties — light + dark tokens
                           # (+ theme.test.ts / typography.test.ts) — category colours: `CATEGORY_COLORS` in `models/category.ts` (resolved per category by the registry; `category-palette.test.ts` guards contrast + distinctness)
  utils/                   # account-display (ACCOUNT_LABELS: the three accounts' names, accountOf), date-utils (newestDate / newestDataMonth = the newest month with data; pass only the rows that count where that matters), formatting (`formatSignedAmount` = THE signed "+US$ 10,00" / "-$U 91,39" text of a row's amount), memo, transaction-display, user-display, user-error, auth-errors, sha256 (import file checksum)
  test/                    # Vitest setup + console guard (unexpected console.error/warn fails a test; user-event is wired into RTL's act()); csv-download.ts captures an exported CSV; render-with-router.tsx = `render` inside a MemoryRouter with `ROUTER_FUTURE`, for components that draw router links (the Gastos tabs); fake-claude-client.ts records Claude requests and scripts answers; fake-backend.ts = in-memory auth + one in-memory repository per user, for the App suites; user-rules.ts builds a UserRules literal keyed like the stores
supabase/
  schema.sql               # PostgreSQL schema (tables, RLS policies)
samples/                   # Example Santander CSV files for testing
```

## Navigation & views

The app uses a fixed 220px sidebar (`AppSidebar.tsx`). The `View` type lives in `AppSidebar`:

```ts
type View = 'overview' | 'transactions' | 'insights' | 'categories' | 'settings'
```

- **Analizar**: Gastos (the `overview` and `transactions` views as two tabs of one page, Resumen | Movimientos, ADR-0009; the sidebar entry opens Resumen and stays current on both; the "sin categoría" badge sits on it), Insights (`insights`)
- **Gestionar**: Categorías (`categories`); at the bottom, the theme switch and **Ajustes**: Configuración (`settings`)
- Every page starts with the `PageHeader` band (title = the sidebar label; its actions on the right). Gastos' band reads "Gastos" on both tabs, with `GastosTabs` (`components/GastosTabs.tsx`: the "Resumen" and "Movimientos" links, PUSH, the current one never navigates) after the title; the review mode keeps its own band, without tabs. Switching tabs carries the period only (`services/filters/gastos-tabs.ts`: `toUrlPeriod` one way, `fromUrlPeriod` the other, the tab's shown period, not the URL's).
- Import is a Radix `Dialog` overlay triggered from the "Importar" button in the header of Resumen and Movimientos and from the "Importar extractos" row of Configuración › Datos — not a view. Insights, Categorías and Configuración's own header have none.
- Resumen shows one period, Año (default) or Mes (`?periodo=2025` / `?periodo=2025-11`, REPLACE, `resumen-period.ts`; read and written by `App.tsx`): the rate line as the page's first line (under the header band), the incomplete-months notice and the Sin categoría nudge, the figures strip (Gasto, Mes típico (Año only), Hogar, Personal, Ingresos, Balance, with the Hogar | Personal share bar under it), then the panels Mes a mes, Categorías, Mayores comercios and ¿Estás ahorrando? (Año only; whichever of the last two is alone takes the row) (ADR-0008). Every summed figure opens exactly its rows. There is no separate charts view.
- Views load lazily (`lazy-views.tsx`) inside `ViewErrorBoundary` + `Suspense` in `App.tsx`.

### Routing

`react-router-dom`; the URL is the source of truth for the view. `src/routes.ts` maps `View` ↔ path (`pathForView`, `viewFromPath`, `titleForView`):

- `/` Gastos › Resumen · `/transacciones` Gastos › Movimientos · `/insights` · `/categorias` · `/configuracion`
- Resumen's period is `/?periodo=YYYY` or `/?periodo=YYYY-MM` (REPLACE; no param = the default; a stale `/?hogar=si` is ignored); the sidebar's Gastos link goes to `/` (from Movimientos too, dropping its query). Document titles: "Gastos · Tatú" on `/`, "Movimientos · Gastos · Tatú" on `/transacciones`.
- Unknown paths render Resumen without redirecting (a redirect could drop a password-recovery hash). Matching ignores case and trailing slashes.
- Movimientos filters live in the query string (`services/filters/url-filters.ts`, e.g. `?categoria=restaurants&periodo=2026-03`), written with `replace`. Drill-throughs from Resumen call `onNavigateToTransactions(filter)` → `filterToSearch`.
- The review mode is `/transacciones?…&revisar=si&modo=revisar` (an overlay of Movimientos in place of the table, REPLACE like the filters; never without `revisar=si`). Entries: Resumen's "Sin categoría" nudge and Categorías' "Revisar N" button (the Sin categoría row's Movimientos cell), the import summary's "Revisar N movimientos" and Insights' Sin categoría "Revisar N →" straight in, the table's "Revisar uno por uno" button from any `revisar=si` table; Esc / "Salir" drop `modo` and keep the filter.
- Categorías' tab is `/categorias` (Categorías), `/categorias?ver=reglas` (Reglas automáticas) or `/categorias?ver=hogar` (Reglas del hogar), REPLACE like Insights' tabs; any other `ver` reads as Categorías; the token lives in `services/filters/categories-tab.ts`, read by `Categories.tsx` itself (`useLocation`). The sidebar's Categorías link opens the first tab.
- Insights' Hogar mode is `/insights?hogar=si` (REPLACE, the `hogar` token; the "Gastos del hogar" tab, next to "Todos tus gastos", is a link to it; the sidebar's Insights link opens Todo): its own generation and cache over the household rows only (ADR-0005).
- Adding a view: extend `View` + the sidebar groups in `AppSidebar.tsx`, both records in `routes.ts`, a loader in `lazy-views.tsx`, and the render branch in `App.tsx`.

## Multicurrency model

Users earn in USD and spend in both USD and UYU. The app converts and combines both into a **home currency** for dashboard and insight totals:

- `homeCurrency` (`'USD' | 'UYU'`) + `fxRate` (number, default `40.5`) — owned by `stores/workspace-store.ts` (exposed via `useUserWorkspace`), persisted in Supabase `user_preferences`
- `convert(amount, from, to, rate)` lives in `services/currency/convert.ts`
- Resumen + Insights: all totals convert + combine into `homeCurrency` (Insights' `InsightInput` is built entirely from already-converted, pre-computed numbers — see ADR-0001)
- Transaction rows: native amount is primary; faint `≈ converted` shown when tx currency ≠ home
- **Currency is a filter** in Movimientos (show USD or UYU rows) — not a view splitter
- `FxChip` lets users edit the rate inline in the rate line under Resumen's title; Settings exposes a numeric input

## Persistence model

- **Transactions, categories, overrides, custom patterns, preferences**: all in Supabase (PostgreSQL)
- **Auth session token**: cached in `localStorage` by the Supabase client (standard Supabase auth behavior, not app data)
- **Zustand store**: holds in-memory state only — no persist middleware. Populated from Supabase on login by `hydrateWorkspace` (`stores/workspace-store.ts`)
- No offline fallback. Unauthenticated users see the `AuthCard` login screen.
- **Per-user lifecycle** (#117): `stores/workspace-store.ts` is the only place that fills (`hydrateWorkspace`) or empties (`teardownWorkspace`) a user's in-memory state — transactions, overrides, custom patterns/categories, preferences, AI config. Every path that ends a session calls `teardownWorkspace` — sign-out, password update and back-to-sign-in through `endSession` (flush pending preference saves → sign out → teardown); new per-user state must be added there. "Reset all data" is `resetWorkspace`. Preferences are saved only by `setPreference`, only for the user whose workspace is loaded and ready.
- **Ports at the App root**: `App` receives `auth: AuthPort` and `createRepository: (userId) => Repository` as props — the Supabase adapters in `main.tsx`, `createFakeBackend()` (`src/test/fake-backend.ts`) in tests. Nothing else builds a repository or calls Supabase; tests never `vi.mock` `services/supabase/*` except the adapters' own tests.
- **Writes** (#119): every transaction write is a function in `services/mutations/transaction-mutations.ts` that takes the signed-in user's `Repository` (`services/repository/`) — never an ambient session. Each change is one `TransactionPatch` per row applied to the repository and then, for exactly the rows the server confirmed, to the store ("screen mirrors database"); a partial write throws `PartialWriteError` (toast "Se actualizaron N de M — reintentar", retry = only the failed remainder). After every await a write checks `isWorkspaceOwner` and drops its local changes if another user signed in. Rule stores (custom patterns, custom categories) take the repository explicitly too. Test writes against `createInMemoryRepository` and assert on the store and the repository, not on request payloads: the mutations' behaviour suite is `src/services/mutations/transaction-mutations.test.ts` (calls the functions directly); the import from a file's bytes is `src/services/import/import-statement.test.ts` (real sample CSVs); `src/hooks/useTransactionHandlers.test.ts` covers only what the hook adds (signed-out rejection, current repository, error clearing).

## Testing approach: strict red-green TDD

Every behavior change is driven by a test, written first:

1. **Red** — write a test for the behavior you're about to add or change. Run it and watch it fail **for the right reason** (the assertion about the missing behavior fails — not an import error, typo or broken fixture).
2. **Green** — write the minimal code that makes it pass.
3. **Refactor** — clean up with the tests green.

- **Bug fixes start from a failing regression test** that reproduces the bug, before touching the fix.
- Behavior testing — tests verify what the system does, not how it does it. Test user-visible outcomes, not internal state or implementation details.
- Any `console.error` / `console.warn` during a test fails it (`src/test/setup.ts`). When a test expects a log, spy on it and assert it: `vi.spyOn(console, 'error').mockImplementation(() => {})` + `expect(spy).toHaveBeenCalledWith(...)`. Test routers use `future={ROUTER_FUTURE}` (`src/router-future.ts`), same as the app
- Tests run with `TZ=America/Montevideo` (pinned in `vite.config.ts`), the only zone Tatu is used in; UTC midnight is the previous evening there, so a date read in local time already fails. `npm run test:tz` (east of UTC, `Europe/Madrid`, and `America/Los_Angeles`) is optional and not part of verification (#267). Setting `process.env.TZ` inside a test does nothing — workers inherit the zone. Date fixtures are UTC calendar days (`new Date('2026-03-01T00:00:00.000Z')`, `Date.UTC`), not local `new Date(y, m, d)`.
- `App.test.tsx` and `App.supabase.test.tsx` are the slow integration suites (full-app render, several seconds per test); run single files while iterating (`npm run tdd:watch` or `npx vitest run <path>`). `testTimeout` is 20s on purpose (#78) — don't add retries.
- Docs-only and tooling-only changes with no behavior to test are the exception; they still have to pass `npm run tdd:verify`.

## Definition of done

A task is done only when:

- The new/changed behavior is covered by tests that were seen failing first (red-green above); bug fixes include their regression test.
- Existing behavior remains covered — no deleted or skipped tests without an explanation.
- `npm run tdd:verify` (Prettier check + `check:docs` + tests + lint) was run and passes. `npm run build` also passes when TypeScript changed (`tsc` type-checks test files too, and CI runs it).
- Docs that describe the changed code (this file, `docs/architecture.md`, `docs/CONTEXT.md`, ADRs) are updated in the same change.

## Commit conventions

- `feat:` for new features
- `fix:` for bug fixes
- `refactor:` for refactors
- `test:` for test-only commits
- `docs:` / `chore:` for docs and tooling
- Each commit should have passing tests
- Keep changes small and logically scoped — one concern per PR
- PR bodies follow `.github/pull_request_template.md` (RED/GREEN evidence, `tdd:verify`, schema change, linked issue); new issues use the forms in `.github/ISSUE_TEMPLATE/`, which apply `needs-triage`
- **Schema changes**: a PR that changes `supabase/schema.sql` must say so in its body (the SQL is applied by hand — see `supabase/README.md`; CI labels it `schema-change`). Never merge it unattended — tag it `needs-human-review` and leave the merge to a human.

## Code conventions

- **Formatting**: Prettier — no semicolons, single quotes, 2-space indent, trailing commas (es5), 80 char width
- **Linting**: ESLint with `@typescript-eslint` — zero warnings allowed
- **File naming**: kebab-case for files, PascalCase for components
- **Types**: PascalCase, defined in `src/models/`, exported through `src/models/index.ts`
- **Constants**: UPPER_SNAKE_CASE (e.g., `CATEGORY_LABELS`, `CATEGORY_ICONS`)
- **Tests**: Colocated with source files as `.test.ts` / `.test.tsx`
- **State**: Zustand with `createStore` (vanilla, SSR-ready), no persist middleware
- **Language**: UI copy is Spanish (rioplatense); code, comments and identifiers are English. User-facing errors go through `utils/user-error.ts` (`UserFacingError`, `userErrorMessage`) so raw Supabase/English text never reaches a toast.
- **Error reporting**: `userErrorMessage` reports unexpected errors to Sentry. An error you log but don't pass to it needs `captureError(error, area)` (`services/monitoring/error-reporting.ts`). Quote user data in error messages (`"${value}"`) so the scrubber redacts it.
- **Categories**: `Category` enum with Spanish labels, emoji icons, and hex colors
- **Typography**: Spectral (display: page titles, the greeting/hero and section headings), Hanken Grotesk (all UI), JetBrains Mono (all amounts). Defined once in `src/styles/fonts.css` + `theme.css` — do not add other font sources.
- **Amounts/numbers**: always use `.amt` CSS class or `font-mono` Tailwind class + `tabular-nums`

## Key domain concepts

- **Transaction sources**: Credit Card, USD Bank Account, UYU Bank Account (3 distinct CSV formats from Santander Uruguay)
- **Categorization**: Pattern-based merchant matching (`merchant-patterns.ts`) with confidence scores (0–1). System learns from user overrides stored in Supabase. Optional AI enrichment on import (see Current status).
- **Dates**: a transaction's `date` is a calendar day at UTC midnight — read it only with UTC accessors or `timeZone: 'UTC'`; "today" is `todayAsUtcDate()`. See "Dates" in `docs/architecture.md` (#58)
- **Deduplication**: by content, not ID — imports match rows by fingerprint (source, raw date, raw description, signed amount, currency) as a multiset, against live rows only (a deleted row imports again as a new one, under a salted ID since the old row keeps its own); on card rows a different card number (`rawData.numeroTarjeta`, via `cardNumber`, shared with the #167 review) is a different charge, while a row lacking it matches either card; a taken ID gets a salted `_cN` suffix (`services/dedup/import-dedup.ts`, #57). IDs (hash incl. row position) are unchanged. Files are decoded UTF-8-else-windows-1252 (`services/parsers/decode-csv.ts`); a re-import repairs rows stored garbled (U+FFFD) in place, same id (#192)
- **Internal transfers**: inferred in the store (`inferInternalTransfers`) by keyword + scored debit/credit pairing within ±2 days, skipping rows at confidence 1, split rows, rows the user left out of the totals (`excludedFromTotals`, also never a pair's partner), rows already in a transfer category and rows categorized by a custom pattern (`isCategorizedByRule`), recomputed on load — see `docs/architecture.md`
- **apply-scope**: When editing a transaction's category — `single` / `matching_past_and_future` / `future_matching_only` — handled by `editTransaction` in `services/mutations/transaction-mutations.ts` (an edit without `displayDescription` leaves names alone; the badge's inline pick is a `single` category-only write with an "Aplicar a los N similares" offer, #279; a name equal to the raw text or its clean label (`isOriginalName`) puts the name back to the original); the Hogar choice of the edit dialog has no scope: a "Recordar para todos los de [comercio]" checkbox (`HouseholdWrite` in the draft: `applyHouseholdToSimilar` saves the rule when checked, `forgetHouseholdRule` deletes it and keeps the row's value when a box that started checked is unchecked; ADR-0007). The dialog's default scope is derived (#281) and conservative: "Todos los similares" only when `defaultsToAllSimilar` (`services/descriptions/default-scope.ts`) says so — the category changed to a real one, no transfer category or split parent in the reach, no hand-set (confidence 1 or none) different category or refund among the similar rows, and N > 1 — else "Solo este" until the user clicks a radio.

## Environment

Requires `.env` with Supabase vars (see `.env.example`):

- `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY` — required for auth + all data
- `VITE_SUPABASE_PASSWORD_RESET_REDIRECT_URL` — for password reset emails
- `VITE_FIREBASE_*` — Firebase Hosting + analytics (optional for local dev)
- `VITE_SENTRY_DSN` — Sentry error reporting (optional; unset = off; production builds only). Exporting `SENTRY_AUTH_TOKEN` / `SENTRY_ORG` / `SENTRY_PROJECT` before `npm run deploy:firebase` uploads source maps (other builds never do). See ADR-0004

**Running the app locally** (no production data): `npm run dev:backend` (needs Docker) then `npm run dev`, log in as `dev@tatu.local` / `tatu-dev-password`. `dev:backend` writes `.env.local`, which overrides `.env`; delete it to point the app back at the remote project. `npx supabase stop` tears the stack down.

## Current status

Redesign complete: sidebar navigation, 5 routed views, multicurrency with FxChip. Hooks extracted from App.tsx; store simplified. Deployed to Firebase Hosting. Test counts and line counts are deliberately not recorded here — they go stale within a PR.

**Known shape of the code:** #140 moved the large views' inline sub-components out, one view per PR, into `src/components/<view>/`: Categorías (`components/categories/`), Resumen (`components/dashboard/`) and Movimientos (`components/transactions/`, which also holds the view's state hooks and `TransactionTable`'s row/card) are done. No view file is over ~600 lines. Put new sub-components in the view's folder, not inline.

**AI categorization (shipped):** with AI enabled and a BYO Claude key in Configuración, an import (`importStatement` → `importTransactions` in `services/mutations/transaction-mutations.ts`) sends new transactions without a user override through `enrichTransactionsWithAi` (`services/ai/transaction-ai.ts`), with the user's past corrections as context (`correction-context.ts`). Best-effort: a failure keeps the pattern-based result. Model = the `aiModel` preference (Haiku/Sonnet, `services/ai/models.ts`). Dev panels in Settings preview it.

**AI Insights (shipped**, ADR-0001 + ADR-0002, `docs/decisions/000{1,2}-*.md`): Claude-generated spending insights over the user's **entire transaction history** (no period navigation — ADR-0002), using the stronger `INSIGHTS_MODEL`, cached in Supabase (`ai_insights`, one row per user — requires a manual `schema.sql` apply, see `supabase/README.md`). Hogar mode (ADR-0005) is a second analysis over the household rows with its own table, `ai_household_insights`, also applied by hand.

**Next initiative**: per-category cross-period comparisons for Insights. Step one (#239): `InsightInput.categoryChanges` carries the numbers the old "Qué cambió" card showed (latest complete month vs. the median of the months before it), so `bleeding_money` / `anomaly` insights can name spend that _spiked_ (in Hogar mode over the household rows only). Still open: a full `categoryTotals × month` breakdown for long-run growth. Then better AI categorization accuracy and confidence scores on top of what ships today.

**Icebox** (not planned; GitHub issues are the source of truth for work): live FX rates from an exchange-rate API, category budgets with alerts, mobile / PWA.
