# Tatu architecture

How data moves through Tatu, the order in which categorization sources win,
where money is converted, and what is stored where. This page describes the
current code. When you change one of the flows below, update the page in the
same PR. Decisions and their reasons are in [`decisions/`](decisions/README.md);
terms are defined in [`CONTEXT.md`](CONTEXT.md).

## Import

A statement goes from file to screen in one pass in the browser, behind one
function: `importStatement` (`src/services/import/import-statement.ts`, bound
to the signed-in user's repository by `useTransactionHandlers`). `ImportCSV.tsx`
only reads the picked file's bytes, shows progress and reports the outcome.
`importStatement` decodes the bytes with `decodeCsvBytes`
(`src/services/parsers/decode-csv.ts`, #192): strict UTF-8 first, falling back
to windows-1252, because Santander exports are Latin-1 (a UTF-8 BOM is
dropped). It then parses, categorizes the parsed rows
(`categorizeParsedData` in `src/services/categorizer/import-categorization.ts`),
then hands the rows to `importTransactions`
(`src/services/mutations/transaction-mutations.ts`) for everything after.
A file it cannot decode or parse rejects with a `StatementReadError`
(`src/utils/user-error.ts`): the parser's own message, or for a parser crash a
generic one with the crash as `cause`; so does the dialog when the browser
cannot read the file ("Error al leer el archivo"). The dialog shows it as
"Error al validar archivo" and reports it to Sentry as `import-parse`. Any
other rejection — saving, the network, a session that ended, a categorizer
crash (a bug in the app, not a bad file) — is "No se pudo importar", area
`import`. `onParsed` only reports progress ("Importando…").
The result is `ImportResult` plus the file type and the month to show.
The parsers are pure: they map columns, dates, amounts, currency and IDs and
never call the categorizer. They keep the statement's text as `description`;
the clean name a bank row shows is derived at render by `statementLabel`
(see [Merchant key](#merchant-key)), not stored.

The dialog takes one or several files (#275) and imports them strictly one
after the other (each import reads the rows the previous one stored: dedup,
taken ids, transfer pairing); closing the dialog or signing out stops the
batch (the file in flight finishes), and so does a `WorkspaceChangedError`.
A file that fails does not stop the rest: with one file the dialog keeps its
error screen ("Intentar nuevamente"); with several, the failed file gets its
own section.

When the import finishes, the dialog stays open on a summary: per file its
account, the period it covers and its row count (`fileRange` / `fileRows` of
`StatementImportResult`: the whole file, whatever was new, "mar. 2025 – dic.
2025 · 64 movimientos"), and the `ImportResult` counts (nuevos · a revisar ·
duplicados omitidos, plus corregidos when the import
repaired descriptions; one entry per count in `summaryLines`). Several files
get one section each, one heading and one set of buttons. A file with nothing
new shows a neutral "No había movimientos nuevos" state instead of success,
adding "Se corrigieron N descripciones" when it repaired some. "N a revisar" is
read live from the stored rows with the ids the import added, through the
Movimientos filter (`countReviewRows` in `services/import/import-review.ts`),
never from `result.added`: rules, AI enrichment and transfer inference change
category and confidence after the rows were classified, and a transfer pairing
a later file completes should stop counting. When at least one new row needs
review, "Revisar N movimientos" opens the review mode (`?revisar=si&modo=revisar`, #305) over the
files' dates (`reviewLink`: the account too when every file shares one; N is
what that link lists, so it can exceed the per-file lines by older rows in the
same dates). Nothing navigates on its own: "Ver movimientos" closes the dialog and opens
Movimientos on the month of the newest new row (the file's newest when
nothing was new; `newestDataMonth` in `src/utils/date-utils.ts`; the newest
among several files), through the same `navigateToTransactions` link Resumen
uses; "Importar otro archivo" resets the dialog to the file picker. A toast
(AI unavailable or incomplete, repairs failed) is said once for the whole batch, naming the files it is about when several were picked; closing the dialog mid-batch still says the toasts of the files already imported, and a user change under the dialog (it is keyed by user id) shows nothing of the old batch. "Revisar N movimientos" opens the review mode: the queue is built from the filtered rows, not the grouped table, so "1 de N" is exactly N. Two bank files (USD and UYU) link to the bank account without a currency.

```mermaid
flowchart TD
    A["CSV file dropped in ImportCSV: bytes to importStatement"] --> A2["decodeCsvBytes: UTF-8 (fatal) else windows-1252"]
    A2 --> B["detectFileType: credit_card, bank_account_usd or bank_account_uyu"]
    B --> C["parseCreditCardCSV or parseBankAccountCSV"]
    C --> E["Per row: generateTransactionId(date, description, amount text, row index)"]
    E --> D["categorizeParsedData, per row: categorizeTransaction(description, type, { rules }), no other context"]
    D --> F["findImportCandidates on Supabase: rows in the file's date window (live, plus deleted for their ids) + rows holding an incoming id"]
    F --> G{"classifyImport: same content (fingerprint) already stored live, as many times?"}
    G -- "yes" --> H["Skipped as duplicate"]
    G -- "matches a live row stored garbled (U+FFFD)" --> R["Repaired in place after the insert: description + raw_data patched, same id"]
    G -- "no" --> S["New row; id salted to id_cN if taken"]
    S --> J{"AI enabled with an API key?"}
    J -- "yes" --> K["enrichTransactionsWithAi + applyAiEnrichment on rows without a user rule (description override, merchant override, custom pattern; rules read after the server answered)"]
    J -- "no" --> L["insertTransactions: sequential 500-row INSERT chunks, tagged with the import run; stops at the first failed chunk"]
    K --> L
    L --> M["store.addTransactions(exactly the saved rows), which runs inferInternalTransfers"]
    M --> N{"every chunk saved?"}
    N -- "yes" --> O["completeImportRun with row counts"]
    N -- "no" --> P["failImportRun: N de M guardadas; error tells the user to import the file again"]
```

Details that matter:

- **Categorization at import uses only the first 8 sources** in the
  [precedence table](#categorizer-precedence). `categorizeParsedData` calls
  `categorizeTransaction` with the user's rules and no other
  `CategorizationContext`, so temporal, similar-merchant and amount hints
  never run at import. `importStatement` categorizes the parsed rows with
  `currentUserRules()`; `importTransactions` takes a fresh snapshot once the
  server has answered (after classification and `createImportRun`),
  categorizes again the new rows a rule in it covers, and gates the AI and
  builds its correction context with that same snapshot — so a rule saved
  while the import waited is honoured. Passing context there
  would change future imports' categories — a separate decision (#64 step 2).
  The golden fixture in `import-categorization.equivalence.test.ts` pins the
  sample CSVs' import categories.
- **AI enrichment replaces the rule-based result** (category, confidence and
  display name) for every new row that has no user rule: no description
  override, no merchant override and no matching custom pattern (steps 1–3
  of the precedence table are enforced in code, not handed to the model as
  advice). `hasUserRule` in `src/services/categorizer/user-rules.ts` is that
  gate, the only one (the dev AI preview uses it too). A description override
  that only renames the row counts as a user rule here — the AI must not
  rename it again — although step 1 gives it no category. Rows the built-in keywords or merchant list matched are still
  sent and overwritten. If the AI call fails, the rule-based result stays
  and the error is returned as `aiError` so the UI can say so.
- **Dedup is by content, not by ID** (#57, `src/services/dedup/import-dedup.ts`).
  `generateTransactionId` hashes the date, description, amount text and row
  _position_, so an overlapping export that shifts rows gives the same bank
  rows new IDs. The ID scheme is left alone (changing its inputs would re-ID
  every stored row); instead each row is fingerprinted by
  `transactionFingerprint` as (source, raw `fecha` string, parser description
  with whitespace collapsed, signed amount in cents, currency):
  - **Multiset match.** A fingerprint stored _k_ times absorbs _k_ incoming
    copies; the rest import. A genuine identical same-day pair imports twice;
    re-importing it (shifted or not) imports nothing. An incoming row first
    claims the stored row with its own ID when everything but the date agrees,
    then any unclaimed row with its fingerprint.
  - **Only live rows match.** A row the user deleted is imported again as a
    new row, so a deletion by mistake is recovered by importing the file again
    (categorized afresh: the deleted row's edits are not brought back).
    `findImportCandidates` reads every row of the file's sources dated within
    the file's date range ± 2 days, paged by key (no 1000-row truncation). It
    has no `is_deleted` filter on purpose: a deleted row still holds its ID,
    so the new row must be salted past it. Split parts are left out (not bank
    rows); a live split parent keeps the original fields and counts once.
  - **The server is the pool.** Rows only in the in-memory store (deleted on
    another device) don't absorb incoming rows; their IDs are only kept clear
    of when salting.
  - **Taken IDs are salted, never reused.** A new row whose ID belongs to a
    different stored row gets `${id}_c${n}` (smallest free _n_; salted IDs
    are re-checked on the server). Salting happens before AI enrichment, which
    maps results back by ID. `persistTransactions` inserts rather than upserts,
    so an ID that still collides fails the import instead of overwriting.
  - **Raw date, not parsed date.** The fingerprint reads `rawData.fecha`, so
    changing how dates are parsed (#58) doesn't change it. A stored row without
    `raw_data.fecha` (not expected — it has always been written) falls back to
    its stored date rounded to the nearest UTC midnight.
  - **A different card is a different charge** (owner decision 2026-10-05).
    Each card's statement is its own file, so the same charge on two cards
    arrives from two imports. `cardNumber` reads `rawData.numeroTarjeta` (the
    masked number, e.g. `XXXXX-4362`, whitespace removed); every pass — same
    ID, fingerprint, and the #192 repair — skips a stored row on another card
    and prefers one on the same card over one whose card is unknown. It isn't
    part of the fingerprint string because a row stored without it (legacy)
    must still match either card: when either side lacks it, matching falls
    back to the fingerprint alone. The authorization number is not used:
    Santander repeats it on every row of an account.
  - **Known blind spots:** two same-currency accounts with an identical row on
    the same day share a fingerprint; credit card
    installments are told apart only by the "Cuota N M" counter Santander puts
    in the description. Duplicates imported before #57 are cleaned up by hand
    with the review below.
  - **Cleaning up older duplicates** (#167, `services/dedup/duplicate-review.ts`
    → `components/settings/DuplicatesReview.tsx`, Configuración → Datos →
    "Buscar posibles duplicados"). `findPossibleDuplicates` groups the live
    rows in the store by `transactionFingerprint`, then splits each group by
    the statement's per-movement reference, which the fingerprint leaves out
    (card number + authorization number on card rows, `referencia` on bank
    rows): rows whose references differ are different movements, e.g. the
    same charge on the same day on two cards. The card number is read through
    the import's `cardNumber`, so the review never groups what the import
    keeps apart. Each loaded row carries
    `importId` (`transactions.import_id`) and `createdAt` (when its run
    inserted it); an import also tags the rows it adds with its run, so the
    store matches a reload. Identical rows from one import run are a genuine
    pair, never shown. A group with a split copy, or with a copy lacking its
    reference, goes to "Revisar a mano"; a group with a row whose run is
    unknown (stored before import runs) is listed apart; both with nothing
    pre-selected. Any other group from two or more runs is flagged: it keeps
    as many copies as the largest single run stored, oldest first, and
    pre-selects the rest. A split parent is never selectable (deleting it
    hard-deletes its parts, so there is no undo). Deleting goes through
    `deleteTransactions` (soft delete + "Deshacer"), and the copy kept
    absorbs the row in a later re-import, so the deleted ones stay out. The
    total shown is `sumCountedTotals(selected).expense` in the home currency.
  - **Repair of rows stored garbled (#192).** Before #192 the file was read
    as UTF-8, so every accented letter of a Latin-1 export was stored as one
    U+FFFD, in `description` and `raw_data`. After the exact passes,
    `classifyImport` runs a third pass over the leftovers: a stored row whose
    normalized description contains U+FFFD matches an incoming row with the
    same source, raw date, signed cents and currency when the descriptions
    agree with each U+FFFD standing for exactly one non-ASCII character (never
    an ASCII one, never another U+FFFD). Same claiming rules (each stored row
    once, live rows only). A match is returned in `repaired` — the
    stored row with the incoming `description` and `rawData` — and
    `importTransactions` patches those two columns through the repository
    after the insert, keeping the row's id, category, display name and tags.
    Repairs are best-effort: one that fails doesn't fail the import (`repairsFailed`; the
    toast says to import again, which retries it). Rules keyed on the garbled
    text — the description override (friendly name from a
    `matching_past_and_future` rename) and the merchant category override —
    are first copied to the corrected text's keys (server, then memory),
    unless a rule already exists there; the garbled keys are kept for rows not
    repaired yet. If copying fails, no row is repaired (the next re-import
    retries both), so a name is never lost. Custom patterns written against
    garbled text are not migrated.
    Misses, which import as new next to the garbled row: an accented letter
    directly followed by a 0x80–0xBF byte (NBSP, º, ª, «, », cp1252 quotes),
    which UTF-8 decoded as one U+FFFD for two characters or as a wrong valid
    character, and NBSPs (whitespace only on the correct side). The seed
    script decodes and repairs the same way.
  - The import result and `completeImportRun` report new / duplicate /
    repaired counts. The import run has no column for repaired rows; they were
    not inserted, so they count in `duplicate_rows` (total = inserted +
    duplicates). The import dialog's summary adds "N corregidos".

  The import run's SHA-256 (`sha256Hex`) is a file checksum for the audit
  record, not part of the ID.

- **Internal-transfer inference is not persisted at import.**
  The rows are inserted before the store adds them, and the
  store runs `inferInternalTransfers` on every write (`addTransactions`,
  `updateTransaction`, `mapTransactions`, `removeTransactions`,
  `setTransactions`), passing `currentUserRules()` at each write. Inferred
  transfer categories are therefore recomputed on
  every load and not written back. No write sends a whole row from the store
  any more: edits send only the patched columns, and a split sends only its
  new parts and the parent's `is_split_parent` flag.
- An import run row (`createImportRun`) is opened before writing and closed
  with `completeImportRun` or `failImportRun`. A failure to close it doesn't
  fail the import.
- **Partial imports (#61).** An import is written in sequential 500-row
  INSERT chunks (`insertTransactions`, `batching.ts`) and stops at the first
  chunk that fails. Chunks already written stay, the store receives exactly
  those rows, the run is marked `failed` with "N de M guardadas: <reason>"
  (there is no `partial` status), and the user is told to import the file
  again: content dedup skips what was saved and inserts the rest. If the
  account changes mid-import, it stops before the next chunk.

## Sync on sign-in

There is no local copy of user data. `src/stores/workspace-store.ts` owns
everything a signed-in user has in memory. On sign-in (and on refetch),
`useUserWorkspace` calls `hydrateWorkspace`, which loads everything through
the repository port (`repository.loadWorkspace()`, Supabase in production)
and replaces the in-memory state in one synchronous step.

```mermaid
flowchart LR
    S["Session user id changes"] --> P["Parallel load from Supabase"]
    P --> T["loadUserTransactions: is_deleted = false, keyset-paged"]
    P --> O["category_overrides, household_rules (listHouseholdRules), description_overrides, custom_patterns, custom_categories"]
    P --> U["user_preferences: theme, currency, fx_rate, AI key and model"]
    O --> R["replaceMerchantCategoryOverrides, loadHouseholdRules, replaceDescriptionOverrides, replaceCustomPatterns, replaceCustomCategories"]
    U --> Q["workspace preferences (defaults when there is no row) + AI config"]
    T --> X["store.setTransactions, which runs inferInternalTransfers"]
```

The sync depends on the user id, not the session object, so a token refresh
doesn't reload everything.

Ordering guarantees:

- **One teardown.** `teardownWorkspace` clears transactions, both override
  maps, custom patterns, custom categories, preferences (back to
  `DEFAULT_PREFERENCES`, including the Claude key) and the AI config. Sign
  out, back-to-sign-in and password update end the session through
  `endSession` (wait for pending preference saves, at most
  `PREFERENCE_FLUSH_TIMEOUT_MS`; sign out; tear down — only for the user
  who was leaving). Sign-out (`AuthPort.signOut`, `supabaseAuth`) ends the
  session everywhere; if that request fails, supabase-js would keep its
  session and sign the user back in on the next refresh, so the adapter
  falls back to the local scope (this device's token only) and still
  rejects. `endSession` decides the outcome once for every caller and never
  rejects: it reports a failure (`captureError(error, 'auth')`, which drops
  network errors) and returns `ok`, `local-only` (torn down; the server may
  not know) or `still-signed-in` (even the local sign-out failed, e.g.
  offline; workspace kept). "Cerrar sesión": `local-only` → sign-in screen
  with "No se pudo cerrar la sesión en el servidor; en este dispositivo ya
  está cerrada."; `still-signed-in` → stays, with "Revisá tu conexión e
  intentá de nuevo." Password update: `still-signed-in` → the app loads
  with "Contraseña actualizada.". Back-to-sign-in shows the sign-in screen
  at once (App's `leaving` state, which also pauses the workspace hook)
  with the form disabled until the session has ended — a sign-in submitted
  meanwhile would be ended by the pending sign-out — and runs `endSession`
  in the background in the same order; `still-signed-in` → back in the
  app with the retry message. A load clears the auth messages
  (`clearMessagesForLoad`), except one set by the transition that triggers
  it (`keepMessagesThroughNextLoad`). Supabase's `SIGNED_OUT` event and a
  session that switches to another user (`setSession` in `useAuthSession`)
  call `teardownWorkspace` directly.
- **Reset all data.** `resetWorkspace(repository, reload)` refuses that
  user's preference edits until it ends (a save landing after the delete
  would recreate `user_preferences`, API key included), waits for pending
  saves (bounded, so a hung request can't block it), then
  `repository.resetAll()` (one table at a time, stopping at the
  first failure; the insights cache last and best-effort). On success the
  same user is marked ready with nothing and default preferences. On a
  failure it calls `reload` — App passes `useUserWorkspace`'s `refetch`, so
  the reload clears stale messages and is abandoned with the hook — and
  throws a `UserFacingError` with the failure as `cause` (reported,
  ADR-0004). If another user signed in meanwhile, their workspace is left
  alone and nothing is reloaded. A save still in flight when the bounded
  wait gave up may land after the delete; once it settles, the row is
  overwritten with the user's current (post-reset) preferences, so the old
  key never survives.
- **Late loads are discarded.** Each hydrate takes a generation number; a
  teardown, a newer hydrate or an abandoned effect invalidates it, and a load
  that resolves late applies nothing.
- **Saves only for the loaded user.** There is no save effect. `setPreference`
  saves only when the signed-in user is the one whose workspace is `ready`,
  through the repository that workspace was loaded with,
  so loading preferences never writes them back and one user's values (e.g.
  their API key, #123) can't reach another user's row. Saves go out one at a
  time, coalesced to the latest values; sign-out and reset wait for them.

## Editing a category: apply-scope

`editTransaction` (`transaction-mutations.ts`) takes one of three scopes from the edit dialog
("Aplicar nombre y categoría a"). The two override kinds are keyed
differently: the description override uses `buildDescriptionOverrideKey`
(dates, references and long numbers removed), the merchant override uses
`normalizeMerchantName` (lowercased, whitespace collapsed).

```mermaid
flowchart TD
    E["editTransaction"] --> S{"applyScope"}
    S -- "single" --> S1["Update this row only: name, category, confidence 1, tags"]
    S -- "future_matching_only" --> W1["writeOverrides"]
    W1 --> F1["Update this row only"]
    S -- "matching_past_and_future" --> W2["writeOverrides"]
    W2 --> M1["findSimilarTransactions: same description key, split parts excluded"]
    M1 --> M2["Update every similar row: category, confidence 1; per-row name cleared if renamed"]
```

`writeOverrides` saves a description override (friendly name plus category)
when the name changed and clears it when a name equal to the original was
given ("original" is the raw text or its clean label, `isOriginalName`). An edit without `displayDescription` leaves names alone (#279): no
per-row name patch, no description override created, and an existing one is
re-saved with its name kept and the new category, because its category outranks
the merchant override in `categorizeTransaction`. It then saves a merchant
override for the category, or clears it when no category was chosen. `single`
writes no overrides, so future imports are not affected.

The two overrides are one unit (rollback policy): both go to the server
first, and the in-memory overrides change only once both saved. If the
merchant override fails, the description override is taken back on the
server (the previous one re-saved, or deleted if there was none) and nothing
changed anywhere. If taking it back fails too, the in-memory overrides show
what the server now holds (the new name) and the error says the category was
not saved. Rows are written after the overrides; if some row chunks fail, the
error says the rule was saved and how many rows were updated, and its retry
re-sends only those rows (never the overrides).

The category in an edit: a category sets it at confidence 1; "Sin categoría"
(`null`) clears category and confidence on this row (`single`,
`future_matching_only`); with `matching_past_and_future`, no category leaves
the similar rows' categories alone.

Rows given a category by hand get confidence 1, so `inferInternalTransfers`
never reclassifies them afterwards. Rows whose category is the one their
winning custom pattern gives (`isCategorizedByRule`) are left alone too (#289).

**Inline pick (#279).** The category badge of a Movimientos row or card is a
button that opens a searchable picker (`CategoryPicker`; a popover on the
desktop row, a bottom sheet on the card; the `c` key on a focused row opens it).
A pick calls `editTransaction` with `single` and only `category` (no name, so
names are untouched). The toast after it offers "Aplicar a los N similares",
which calls it again with `matching_past_and_future` (N comes from
`findSimilarTransactions` over all the user's rows, the same rule the write
uses), and "Deshacer", which calls `restoreCategories`: the row's category and
confidence put back exactly from a snapshot, writing no overrides. One counter
per row (`useCategoryWrites`) withdraws an old toast when the row is written
again. There is no Deshacer after "Aplicar".

**Bulk category writes (#282).** The selection bar's Categorizar (the shared
`CategoryPicker` in a popover) and Volver a sugerir
(`autoCategorize`) offer "Deshacer" through `restoreCategories`, from a
before-snapshot read from the store: only rows the write changed are offered, and
at the click only rows still holding what it wrote are restored. No Deshacer is
offered after a failed or partial write (its toast's action is "Reintentar").

**No contar.** A row's own flag, `excludedFromTotals` (the
`transactions.excluded_from_totals` column, always sent on insert): the row keeps
its category and is left out of every total (`countsTowardTotals`).
`setExcludedFromTotals` writes it for one row (the row's eye button, "No contar"
/ "Contar", not offered on a split parent or a row its category already leaves
out) or for the selection (the bar's No contar); a split parent carries its
parts with it, and a split copies the parent's flag to its parts.
`useExcludeWrites` owns both toasts, whose Deshacer writes the opposite value to
exactly the rows that write changed, skipping any row written since (one counter
per row). Transfer inference neither recategorizes nor pairs with a row left out,
and category counts (Categorías, the sidebar's Sin categoría badge) leave such
rows out, like the lists they open. Rows stored with the `ignored` category
before the flag keep it.

**Default scope (#281).** The edit dialog's "Aplicar nombre y categoría a"
starts as "Solo este movimiento" and becomes "Todos los similares" only when
`defaultsToAllSimilar` (`services/descriptions/default-scope.ts`) says so;
clicking any radio makes the choice sticky. It is derived, not initial state,
because the dialog always sends the row's current category and
`matching_past_and_future` stamps it, at confidence 1, on every similar row
(and a save has no Deshacer). So it is true only when the category changed to
a real one, neither it nor the old one is a transfer, no similar row is a
transfer or a split parent (stamping a transfer stops its pairing from ever
re-marking it), no other similar row holds a hand-set (confidence 1)
different category, the row is not a split part, and the write reaches
another row (`countSimilarEditReach(…, false) > 1`). The post-save offer
covers the rest. The dialog sends `displayDescription` only when the name
field was edited (an untouched own name would otherwise be spread to every
similar row as a rename).

**Split merchant (#281).** `findCategorySplits`
(`src/services/descriptions/category-splits.ts`) says which rows have similar
rows in another category, by row id, with the same key as
`findSimilarTransactions` (`buildDescriptionOverrideKey`), so "Aplicar a los N
similares" makes the split go away. Left out, neither counted nor flagged:
credits (a refund must not flag every purchase), split parents and parts, Sin categoría rows (Revisar and the nudge cover
them), and transfer rows (their category is set per row by the pairing in
`inferInternalTransfers`, so one description can be paired one month and not
the next). Every row of a split group gets the "≠" (`CategorySplitMarker`)
with `categorySplitLine`: where the others are. `Transactions.tsx` computes it
once over all the user's rows (`useCategoryWrites().categorySplits`). After a
dialog save with `single` that changed the category, `offerAfterEdit` shows
the save's toast with "Aplicar a los N similares" when any other similar row
(Sin categoría included, transfers and split parents not) is in another
category and the reach holds no transfer or split parent; no "Deshacer" (it would not restore the name or tags the same save
changed), none when the household "forget" owns the toast's action, none after
`future_matching_only`. `supersede` withdraws the row's older in-place toast
on every dialog save that writes.

## Categorizer precedence

`categorizeTransaction(description, type, { rules, ...context })` in
`src/services/categorizer/transaction-categorizer.ts` tries these sources in
order and returns the first match. A different order changes which category
real money lands in, so keep this table and the function in sync.

The user's rules come in as a value, `UserRules`
(`src/services/categorizer/user-rules.ts`: description overrides, merchant
overrides, custom patterns); steps 1–3 and 8 read only that value, never the
stores. Call sites read it with `currentUserRules()` after their last
await (import, Volver a sugerir, the dev panels), so each rule type keeps its
one owner store. The value is an immutable snapshot (read-only types; the
three stores replace their objects on every write, never mutate them), so
learned patterns are built once per merchant-overrides object: one
`UserRules` value builds them once however many rows it categorizes. An empty value (`emptyUserRules()`) withholds the rules —
learned patterns included, since they are built from the merchant overrides —
which is how the categorizer eval
(`src/services/categorizer/eval/agreement.ts`) scores the built-in
sources.

| #   | Source               | Confidence                                                                                                                                                                                                                                               | Function                                       | Notes                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Empty description    | 0                                                                                                                                                                                                                                                        | (inline)                                       | Returns `uncategorized` before anything else when the normalized description is empty.                                                                                                                                                                                                                                                                                                |
| 1   | Description override | 1.0                                                                                                                                                                                                                                                      | `findDescriptionOverride`                      | Only when the override has a category.                                                                                                                                                                                                                                                                                                                                                |
| 2   | Merchant override    | 1.0                                                                                                                                                                                                                                                      | `findMerchantCategoryOverride`                 | Keyed on the code-stripped normalized description (`merchantOverrideKey`: POS prefix, dates, times, auth codes and long numbers removed, the same key "Todos los similares" uses), so a category set on one row reaches the merchant's later rows; an override stored before that, under the exact normalized description, is still read and is deleted when the row is edited again. |
| 3   | Custom pattern       | 0.95                                                                                                                                                                                                                                                     | `matchCustomPattern`                           | First matching user rule (`contains`, `starts_with`, `exact`). Can also set a display name.                                                                                                                                                                                                                                                                                           |
| 4   | Fee keywords         | 0.95                                                                                                                                                                                                                                                     | `FEE_KEYWORDS`                                 | Whole-word match (`comision`, `cargo`, `interes`, …) → `fees`. Skipped for an own-account sweep (`traspaso`), which step 5 then catches.                                                                                                                                                                                                                                              |
| 5   | Transfer keywords    | 0.9                                                                                                                                                                                                                                                      | `TRANSFER_KEYWORDS`                            | → `internal_transfer`. Skipped when a named external beneficiary matches `EXTERNAL_BENEFICIARY_RE`, or for a credit containing `recibida`.                                                                                                                                                                                                                                            |
| 6   | Income keywords      | 0.9                                                                                                                                                                                                                                                      | `INCOME_KEYWORDS`                              | Credits only (`sueldo`, `salario`, `deposito`, …) → `income`.                                                                                                                                                                                                                                                                                                                         |
| 7   | Merchant patterns    | Pattern base (0.75–0.95); × 0.95 if the match is partial; fuzzy fallback = base × similarity × 0.9, similarity at least 0.5 and more than half of the pattern's tokens anchored by an input token (equal, a 4+ character prefix, or a close misspelling) | `getMerchantCategory` → `matchMerchantPattern` | Built-in Uruguayan merchant list; the highest-confidence match wins.                                                                                                                                                                                                                                                                                                                  |
| 8   | Learned patterns     | ≤ 0.75 (share of tokens matched × 0.75)                                                                                                                                                                                                                  | `matchLearnedPattern`                          | Tokens shared by at least 2 merchant overrides, more than 60% of them for one category (`buildLearnedPatterns`). Bank wording and payment processors are tokenizer stopwords, never learned.                                                                                                                                                                                          |
| 9   | Temporal patterns    | 0.5 monthly → `utilities`; 0.4 weekly → `groceries` (review band)                                                                                                                                                                                        | `getTemporalSuggestion`                        | Debits only. Needs `context.temporalPatterns`.                                                                                                                                                                                                                                                                                                                                        |
| 10  | Similar merchant     | ≤ 0.6 (similarity × 0.6, similarity at least 0.5)                                                                                                                                                                                                        | `findSimilarMerchant`                          | Needs `context.categorizedMerchants`.                                                                                                                                                                                                                                                                                                                                                 |
| 11  | Amount heuristics    | 0.15–0.25                                                                                                                                                                                                                                                | `categorizeByAmount`                           | Debits only. Needs `context.amount` and `context.currency`.                                                                                                                                                                                                                                                                                                                           |
| 12  | Fallback             | 0                                                                                                                                                                                                                                                        | (inline)                                       | `uncategorized`.                                                                                                                                                                                                                                                                                                                                                                      |

Steps 9–11 only run when a `CategorizationContext` is passed. In the app that
happens only in `autoCategorize` (the "Volver a sugerir"
bulk action in the Categorizar popover of Movimientos) and in the developer `CoverageAnalysis` tool.

Tests in `transaction-categorizer.test.ts` that pin the order:

- "should use description override category for noisy descriptions" (step 1)
- "should keep using merchant override when description override has no
  category" (step 1 needs a category; step 2 then wins)
- "should prioritize overrides over custom patterns" (2 before 3)
- "should use custom pattern before keywords" (3 at 0.95)
- "should prioritize fees over transfers" (4 before 5)
- "does not auto-Transfer TRANSFERENCIA RECIBIDA credits" and the
  external-beneficiary cases (step 5's exclusions)
- "should use learned patterns for new merchants" (step 8, ≤ 0.75)
- "should use temporal patterns when available" (step 9)
- "should use amount heuristics as last resort" and "should not use amount
  heuristics for credits" (step 11)

The tests don't pin every adjacent pair. For example, 1 before 2 with both
holding a category, 6 before 7, and 7 before 8 come from the code order only.

### What can change a category after the categorizer

| Step                              | Where                               | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AI enrichment (import only)       | `applyAiEnrichment`                 | Replaces category, confidence (model value, clamped 0–1, default 0.7) and display name on new rows without a user rule (`hasUserRule`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Internal-transfer inference       | `inferInternalTransfers` (store)    | Bank rows only. Debits with transfer wording become `internal_transfer` (or `external_transfer` with a named beneficiary) at 0.9. A debit paired with a matching credit within 2 days gets 0.92, 0.95 or 0.98, depending on the match score. Skips rows at confidence 1, split rows, rows already in a transfer category, and rows a user rule categorized (`isCategorizedByRule`: the winning custom pattern's category, no override winning); such a row still pairs, so its counterpart can be marked. Categorías calls `transactionStore.reinfer()` after a custom-pattern add, edit or delete, so the rule change shows at once. |
| User edit / bulk categorize       | `editTransaction`, `bulkCategorize` | Sets the category at confidence 1.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Rule applied to past rows         | `applyPatternToPast`                | Sets the rule's category (and display name) at 0.95 on the rows `rowsRuleWouldChange` returns: matching rows the rule wins, not split rows, not at confidence 1, not already applied; a row the user renamed keeps its name, and the category is written under its current id. Runs on create/edit with "Pasadas y futuras" and from a rule's "Aplicar a los N".                                                                                                                                                                                                                                                                      |
| Volver a sugerir (autoCategorize) | `autoCategorize`                    | Re-runs the categorizer with context on the selected rows; writes a result only when it is not `uncategorized`, at least as confident as the row's current category (a row without a recorded confidence counts as 0.55; a confidence-1 row is beaten only by a user rule at 1) and changes something. The similar-merchant pool is the merchant overrides, then rows categorized at 0.55 or more that are not in an ignored category, one entry per merchant; a row never sees its own merchant.                                                                                                                                     |

## Dates

A transaction's `date` is a **calendar day, held as that day's UTC midnight**
(#58). The convention lives in `src/utils/date-utils.ts`:

- **Write:** `parseSantanderDate` returns `Date.UTC(y, m, d)`, so a row is the
  same instant whatever zone the importing browser is in. The transaction ID
  hashes the raw `DD/MM/YYYY` text, not the `Date`, so the convention does not
  change IDs.
- **Load:** rows stored before #58 sit at the importing browser's local
  midnight (`T03:00Z` from Uruguay). `loadUserTransactions` snaps every date to
  its calendar day with `toCalendarDay` (rounds to the nearest UTC midnight,
  right for any writer from UTC-11 to UTC+12). There is no backfill: a stored
  `T03:00Z` row is rewritten as `T00:00Z` only if something upserts the whole
  row again (splitting).
- **Read:** only UTC accessors (`getUTC*`, `toDateKey`, `toMonthKey`,
  `toISOString().slice(0, 10)`) or `Intl.DateTimeFormat`/`toLocaleDateString`
  with `timeZone: 'UTC'` (`formatDate`, `formatDateCompact`). Never
  `getDate()`/`getMonth()`/`getFullYear()` or a formatter without `timeZone` on
  a transaction date — in Uruguay that shows `T00:00Z` as the previous day.
- **Ranges:** month/period bounds are UTC (`periodDateRange` and the
  `T00:00:00.000Z`…`T23:59:59.999Z` bounds in `filterTransactions`,
  `services/filters/transaction-filter.ts`), so a Movimientos drill-through
  holds exactly the rows Resumen summed (`toMonthKey`) for that month.

## Movimientos filtering

One pure function decides which rows match (#121):
`filterTransactions(rows, filters: UrlFilterState, { recentAnchor })` in
`services/filters/transaction-filter.ts`. Its input is the same state the URL
holds (`url-filters.ts`), period included, so the filtered table, the URL and
a reload all agree. Split parents never match; rows that don't count toward
totals match only with `showIgnored`; categories are compared through
`normalizeCategoryId`, the merchant by its exact merchant key (`merchantKeyOf`,
see Merchant key below), amounts by absolute value, search over display name +
raw description + tags. The Hogar filter (`household`: `all` / `household` /
`not_household`, `?hogar=si` / `?hogar=no`; any other value reads as `all`)
keeps the counted expenses whose `rowHouseholdView` status is household, or,
for `not_household`, the counted expenses whose status is not (Resumen's
Personal figures open it); it takes the user's category
rules as `options.householdRules` (callers pass
`currentHouseholdRules()`: category defaults + merchant rules; `useTransactionFiltering` reads it at render, so
a changed default re-filters). `sortTransactions` orders the result.

The A revisar filter (`review`, `?revisar=si`) keeps the rows
`needsCategoryReview` flags (uncategorized, or automatic with a confidence
under 0.55), the same ones the "Revisar" marker shows; it ANDs with every other
filter and counts as "filtrado". The import summary's "Revisar N" link opens its review mode.

The review mode (`reviewMode`, `?modo=revisar`) is a mode on top of that
filter, not a filter: it parses only beside `revisar=si` (alone it reads as
off), serializes right after it, `hasActiveFilters` and `filterTransactions`
ignore it, and "Limpiar todo" resets it. With it on, `Transactions` renders
`ReviewMode` (`components/transactions/ReviewMode.tsx`) in place of the table:
the A revisar rows one at a time, biggest home-currency amount first, with the
category picker open and the suggestion (`reviewSuggestion`: the row's own
low-confidence category, else the most frequent one among its confident
similar rows) first. The queue (`buildReviewQueue`, `services/review/`) is a
snapshot taken on mount and never re-derived from the live filter, so
progress ("4 de 7") does not shrink under the user. A queue row is done when
the live store says it no longer `needsCategoryReview` (or it was skipped
with `s`), so a pick, an "Aplicar", a transfer inference or a delete all
advance it without a second source of truth. Picks go through
`useCategoryWrites.pickForReview` (the badge's write and guards without its
toast): an inline strip offers "Aplicar a los N similares" and "Deshacer"
(the same guarded actions as the toast), and the card is busy while a write of
the row is in flight. Escape / "Salir" return to the A revisar table.
Entries: Resumen's "Sin categoría" nudge (uncategorized expenses and
income, no type, so its "N gastos y M ingresos" is the queue's size),
Categorías' "Revisar N", the import
summary's "Revisar N movimientos", Insights' Sin categoría "Revisar N →" (expenses only; in
Hogar mode the household cut carries into the queue) and the table's "Revisar
uno por uno" button. A reload restarts at "1 de M" over what
is left.

`useTransactionFiltering` holds that state in React as one value (seeded once
from the URL; the view fills in its default period first): it returns
`filters` (a `FilterState`, period always set), `update(patch)` (merges the
patch's defined fields; a patch that changes nothing keeps the same value, so
the URL write-back stays quiet), `clear()` (every filter back to its default,
all dates, ignored rows hidden) and `setDateBound(bound, value)` for the date
inputs (a custom range keeping the other end of the current period,
`periodWithDateBound`). The three updaters are stable and apply to the latest
state. The page lives in the same state as the filters, the "últimos n
meses" anchor and the sort: anything that changes which rows are on a page (a
filter, a date bound, clearing, re-anchoring to a new month, or the sort) goes
back to the first page in the same update (#231); a patch that changes nothing
keeps the page. The page shown is clamped to the last one where it is read,
so it never renders empty when the results shrink.
The hook sorts, groups split parts under their parent (`groupSplitRows`) and
paginates. It freezes the "últimos n meses" anchor (the newest row) when that
period is chosen, so an import does not shift the window. `TransactionFilters`
takes `filters` and emits patches: its primary row is search · Categoría · the Hogar
chip · "Filtros", and Cuenta, Tipo, Moneda, Monto and "show ignored" live in
the `FiltersPanel` behind that button (each active one also a chip); "filtrado" is `hasActiveFilters(filters)`
(`url-filters.ts`; the period and "show ignored" don't count), computed once
by the view and passed down. The same rule decides that a link which filters
but names no period means all time (`filterToSearch` and the view's default). Export writes the rows it is handed; if it ever has to filter, it
calls `filterTransactions`.

- **Day distances** (transfer pairing's ±2 days, recurring cadences) count
  whole calendar days with `calendarDaysBetween` / `utcDayNumber`.
- **Today** is the user's local calendar day: `todayAsUtcDate()` builds it from
  local `getFullYear/getMonth/getDate` and expresses it as a UTC calendar date,
  so "este mes" compares like with like. Real instants (`generatedAt`,
  `updated_at`, `createdAt`, the PDF "Generated" line) are timestamps, not
  calendar days, and are shown in local time (`formatLocalDate`).

Tests run with `TZ` pinned to `America/Montevideo` (`vite.config.ts`), the
only zone Tatu is used in. UTC midnight is 21:00 the day before there, so a
date read in local time already fails in that run. `npm run test:tz` reruns the
suite in `Europe/Madrid` and `America/Los_Angeles`; it is optional and not part
of `tdd:verify` or CI (#267). `TZ` can't be switched inside a test: test
workers inherit it from the main process.

## Money conversion

All conversion happens in the browser, at render or aggregation time, with
`convert(amount, from, to, rate)` from `src/services/currency/convert.ts`.
`rate` means 1 USD = `rate` UYU. Stored amounts are always native: positive
`amount` plus `currency`. Nothing converted is persisted.

| Caller                                                                                                                                     | What it converts                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `chart-data.ts` (`buildCategorySpendingConverted`, `buildMonthlyTrendsConverted`, `uncategorizedIncome`, `buildMerchantSpendingConverted`) | "Mayores comercios", the Sin categoría nudge, Categorías and Insights' `topMerchants`, in the home currency     |
| `category-changes.ts` (`categoryChanges`)                                                                                                  | Insights' `categoryChanges` and the US$ 10 noise floor (Resumen's Mes changes reuse it)                         |
| `spend-overview.ts` (`buildSpendOverview`)                                                                                                 | Resumen's Hogar / Personal spend, income and mes típico per year and month (#315, ADR-0008)                     |
| `insight-data.ts` (`buildInsightInput`)                                                                                                    | Every number handed to the Insights model, rounded to cents (`scope: 'hogar'` = household rows only, no income) |
| `Transactions.tsx`, `TotalsStrip.tsx`                                                                                                      | Filtered-set totals; Gastos' combined `≈ US$` line (always in USD, via `sumCountedTotals(rows, 'USD', …)`)      |
| `TransactionTable.tsx`                                                                                                                     | The faint `≈` converted amount next to a native one                                                             |
| `review-queue.ts` (`toHome`)                                                                                                               | The review mode's queue order, its done total and the card's `≈` line                                           |

The home currency (`preferredCurrency` from `useUserWorkspace`, passed down as
`homeCurrency`) and `fxRate` (default 40.5) come from `user_preferences`.
Which rows the totals add up is decided in one place, described next.

## Complete months

A month's totals only mean something once every account's rows for it are
imported. `completeMonths(transactions, currentMonth)`
(`src/services/charts/complete-months.ts`) is the one rule (#293, the owner's
"hybrid" decision; it supersedes c78b8bf's leniency toward sparse accounts):

- An account covers a month it has rows in, under the edge rules: in the
  account's first month, its first row is within the first 3 days; in its
  last month, its last row is within the last 3 days.
- A month with no rows from an account is missing unless the account is
  dormant: its latest earlier row is more than 45 days before the month's
  1st (strictly; exactly 45 is still missing). This holds mid-history too, so
  a long quiet spell doesn't stall the comparisons.
- A month no account covers (no rows at all, or every account dormant) is
  never complete, and neither are `currentMonth` and later.

Trade-offs: the first month with no rows after a row is always caught; the
second only if the latest earlier row is within 45 days of that month's 1st
(roughly, the row was after the middle of the month before the gap), and later
months of a long skip read as dormant. A quiet month within 45 days of a row
reads as incomplete: a genuinely quiet active account (rows every other
month) makes those months incomplete, and the hint then asks for a statement
that adds no rows. That is the cost the owner accepted with "hybrid". A card
billing cycle that straddles two months (Aug 5 to Sep 4) and is skipped still
leaves rows in both and isn't detected, and neither is an account back from
dormancy whose first row that month is on the 20th: the by-the-3rd test reads
only the account's very first row, so that month counts as covered. Resumen and
Insights both pass today's month (`todayAsUtcDate`), so a month still running
by the clock is never compared, even when every account already covers it to
within 3 days of its end.

- `monthCoverage` is the same pass with the detail: per month, which
  accounts cover it (`covered`), which don't (`missing`; a dormant account is
  in neither) and which of those have no row at all that month (`absent`:
  before the account's first row, after its last, or a statement skipped
  between two imported ones).
  `completeMonths` is derived from it.
- `categoryChanges` (Insights' `categoryChanges`, and Resumen's Mes
  category medians) compares only complete months.
- `buildSpendOverview` (#315) takes `complete`, `missing` and `absent` from `monthCoverage` over every row; its mes típico is the median over complete months only (a year's, or up to 12 before a month), a complete month without spend counting as 0, and none before the first complete month. Its Hogar median is the median of the monthly Hogar totals (what the removed "Un mes típico del hogar" showed), and its category medians equal `categoryChanges`' when the months are the same (`spend-overview.test.ts`); a complete month whose only rows are ignored (transfers) counts as 0.
- Resumen's notices (`PeriodNotices`) name what `monthCoverage` says. In
  Año, one line lists the incomplete months before today's ("no entran en el
  mes típico"), with the "Importar extracto →" button only when some listed
  month has an `absent` account; the running month is time, not missing data,
  and is never listed. In Mes, an incomplete month says which accounts it
  lacks ("A ago. 2026 le faltan datos de Cuenta USD · no se compara hasta que
  esté completo") and the running month says it hasn't ended. The copy says
  "le faltan datos de" because the rule can't tell "not imported" from
  "quiet"; it names `missing` accounts and offers the import only for `absent`
  ones, never for an account whose statement is imported but starts after the
  3rd or ends early.
- Mes compares a month only when it is complete, against its mes típico: the
  median of the complete months before it (up to 12; none = no comparison). An
  incomplete or running month shows its total with no ▲ / ▼. "Mes a mes" draws
  every month and marks partial ones (hatched bars, "mes incompleto" on their
  buttons). The savings verdict ("Mes típico", "N de M meses completos en
  positivo") uses complete months only, and names the months left out (#244).
- Movimientos' month picker marks months with rows that aren't complete (a
  hollow dot, "mes incompleto"). It uses every row and today's month, like
  Resumen. Its counts come from `monthRowCounts`, so a caption equals the
  header's "N movimientos" after picking that month.

## What a category id means

A transaction stores a category id string. `resolveCategory(id)`
(`src/services/categories/category-registry.ts`) is the one answer to "what
is this category?" for every surface — badge, row icon, filter chips, Resumen's Categorías table,
"Mayores comercios", Categorías cards, CSV export and totals
(`isIgnored`). Its `id` always equals `normalizeCategoryId(id)`, the key rows
are grouped and filtered under, so a label never disagrees with the group it
labels. `getCategoryDefinitions()` (the pickable list) is built from the same
resolved rows, so it lists the same ids. The one ignore rule lives in the
registry; `isCategoryIgnored(id)` is its allocation-free form for the per-row
totals path, and `needsIgnoredFlag` decides when a row also shows the
"Ignorada" flag. Empty icons fall back to the built-in (or 🏷️) icon.

Custom category and override ids are normalized once, as they enter the
store (`replaceCustomCategories` in `category-store.ts`): each row is keyed
by `normalizeCategoryId` (trimmed, lowercase, pre-rename alias resolved), and
the server ids behind a category are kept in `storedIds`. Several stored
rows can name one category — `Viajes` and `viajes`, or a legacy `transfer`
row next to `internal_transfer`: the row stored under the current id (else
the smallest id) supplies the settings shown, and every write (upsert,
archive) goes to **all** of them, so editing a legacy `Viajes-Familia` row
never creates a `viajes-familia` duplicate, a deleted category can't come
back from a row the screen never showed, and the server converges. While
collapsed rows disagree, each load logs one `console.warn` naming them. No
schema change, no migration. The registry therefore does a plain lookup by
id; it no longer resolves aliases or breaks ties itself.

| Stored id                                          | Resolves to                                                                                                                                                                              |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| missing, `''`                                      | Sin categoría (and follows its ignore flag, like a row stored as `uncategorized`)                                                                                                        |
| built-in, any casing, or a pre-rename alias        | the current built-in, with the user's label / colour / icon / ignore override if any (a stored colour equal to a shipped default — `PAST_CATEGORY_COLORS` — follows the current palette) |
| a loaded custom category                           | its stored name, colour (one equal to a past or current `DEFAULT_CATEGORY_COLOR` follows the current default), icon and ignore flag                                                      |
| `ignored` (written by "No contar" before its flag) | "Ignorada", left out of totals; a legacy custom row keyed `ignored` supplies its label and can only un-ignore it explicitly                                                              |
| anything else (usually a deleted category)         | itself: label derived from the id, neutral colour, 🏷️, counted in totals, `known: false` — never Sin categoría                                                                           |

Deleting a custom category archives its row and stops loading it, so the
stored name of a deleted category is not available; its rows keep the id and
take the last line of the table everywhere.

## What counts toward totals

`src/services/spending/spending-rules.ts` owns the rule, so a number the user
clicks equals the sum of the rows it opens. Callers never re-derive it from
`isSplitParent` or `resolveCategory(id).isIgnored`; a new exclusion is added there.

| Predicate                              | True for                                                                                                                                                                                                                                           | Used by                                                                                                                                                                                     |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `countsAsRow`                          | Every row except a split parent (an inert container its parts stand for). Ignored-category rows still count as rows.                                                                                                                               | Lists and row counts: `filterTransactions`, Categorías counts and rule matches, the "Sin categoría" badge, `needsCategoryReview`, "Qué cambió" account coverage                             |
| `countsTowardTotals`                   | A row (`countsAsRow`) the user did not leave out (`excludedFromTotals`, "No contar") whose category is not ignored (`isCategoryIgnored`, the cheap form of `resolveCategory(id).isIgnored`: transfers, the `ignored` id, user-flagged categories). | Resumen's counted rows, monthly trend, month summary, the "show ignored" toggle, the export's `cuenta_en_totales` column                                                                    |
| `isCountedExpense` / `isCountedIncome` | `countsTowardTotals` and a `debit` / `credit`.                                                                                                                                                                                                     | Category, currency, account and merchant spend; "Qué cambió"; every expense number in `InsightInput`; `uncategorizedIncome` (the nudge's income count, Ingresos' "incluye … sin categoría") |
| `sumCountedTotals`                     | Income, expense and net of the counted rows, in the home currency.                                                                                                                                                                                 | The Movimientos totals strip (also its Gastos `≈ US$` combined, called with `'USD'`), each month of `buildMonthlyTrendsConverted`, `buildCurrentMonthSummary`                               |
| `sumCountedExpenseByCurrency`          | Counted expense per native currency, never converted.                                                                                                                                                                                              | The Movimientos Gastos line (`US$ … · $U …`, only when both have expense), Hogar tile included                                                                                              |

## Resumen: a year or a month, Hogar | Personal

`Dashboard.tsx` (Resumen, ADR-0008) shows one period at a time: a year (Año,
the default) or a month (Mes). It builds one `buildSpendOverview(transactions,
householdRules, homeCurrency, fxRate, currentMonth)` memo
(`services/charts/spend-overview.ts`) and every figure on the page reads it.

- **What the overview holds.** Per month (`OverviewMonth`): Hogar and Personal
  spend (`PartSpend`; Personal is every counted expense that is not household,
  Sin categoría included), income and its uncategorized part, and `complete` /
  `missing` / `absent` from `monthCoverage` over every row. Per year
  (`year(y)`): the same summed, the 12 months, the incomplete months and the
  mes típico. Per month (`month(m)`): its mes típico, its `Change` against it
  and its category lines.
- **The mes típico** is the median of the monthly totals over complete months
  only (a year's, or up to 12 before the month), a complete month without
  spend counting as 0; Hogar and Personal have their own medians and the
  parts don't sum to the total's median. With no complete month there is no
  mes típico and no comparison. `changeAgainst(value, typical, floor)`
  decides ▲ / ▼ / "≈ como siempre"; the US$ 10 floor (`NOISE_FLOOR_USD`)
  lives in `category-changes.ts`.
- **The period** is `ResumenPeriod` (`services/filters/resumen-period.ts`),
  in the URL as `/?periodo=2025` or `/?periodo=2025-11`. `App.tsx` reads it
  (`resumenPeriodFromSearch`) and writes it with REPLACE
  (`resumenPeriodToSearch`); anything unreadable or outside the data reads as
  the default (the year of the newest complete month, else of the newest
  month with a counted row) and the default is never written on mount. A
  stale `/?hogar=si` is ignored. The sidebar's Gastos entry opens `/` (a reselect on
  Resumen drops the query; from Movimientos it is a plain navigation to `/`).
  The Gastos tab links carry the period only (ADR-0009; `gastosTabs` in
  `services/filters/gastos-tabs.ts`). `keepsQueryOnReselect` in
  `src/routes.ts`: only Movimientos keeps its query, for a link with no
  filters opened from Movimientos itself. A bar of "Mes a mes" opens its month; switching Año to Mes opens the
  newest complete month.
- **Drill-throughs** go through one wrapper that adds the period
  (`toUrlPeriod`: a range for a year, a month for a month; the URL's months
  are 0-based, `ResumenPeriod`'s are not). The Hogar part opens
  `household: 'household'`, the Personal part `household: 'not_household'`,
  and Personal's "sin categoría" line the uncategorized category with
  `not_household`; a category's total carries no household key. Ingresos
  opens `type: 'credit'`. The one exception is the Sin categoría nudge: it
  reads all history and every row (expenses and credits) and opens them
  without household or period, because it is the to-do, not a figure of the
  page.
- An uncategorized row with no choice or merchant rule is not household
  (ADR-0007), so it is Personal here, never in the Hogar total.
- Hogar's category defaults are read at render: nothing subscribes to the
  category store, and the numbers follow a changed default because coming back
  from Categorías remounts the view (as in `useTransactionFiltering`); the
  rules value changes identity when a default does, so the memo re-runs.
- Insights keeps the Todo / Hogar mode (`/insights?hogar=si`); the token lives
  in `services/filters/url-filters.ts` (`householdModeFromSearch` /
  `householdModeToSearch`) and `App.tsx` reads it on Insights only.

## Merchant key

`src/services/merchants/merchant-key.ts` (#120) decides which rows are "the
same merchant", so Resumen's "Mayores comercios", its drill-through to
Movimientos (`?comercio=<key>`, matched by `filterTransactions`),
Insights' `topMerchants`, recurring-charge detection and the Insights cards'
drill (`insight-actions.ts`: a card's merchant label resolves to the exact key)
all group the same rows. Never group by `description` or `getDisplayDescription` directly.

- `merchantKeyOf(tx)`: the user's rename (`displayDescription`, else a live
  description override) folded (lowercase, no accents, `*` as a space, single
  spaces); otherwise `rawMerchantKey(description)` — split parts too, since
  they are prefilled with the parent's bank description.
- `rawMerchantKey`: drops tokens with digits (auth/reference codes, "Cuota 09
  10", branch numbers) except after `NRO`, `NRR:…`, the `TARJ: ####1234` card
  mask, and a trailing `, PLACE` (any short place in the debit-card shape that
  has a `TARJ:` mask; otherwise only a known Uruguayan place that is not also
  a common name, and never on transfer/Supernet rows, which end in a person's
  name); then folds. A name glued to a code by `/` keeps the name
  ("12345/HARGUINDEGUY" → "harguindeguy", #227). If that leaves nothing, a
  bare processor/bank prefix (`GENERIC_KEYS`, e.g. a nameless Supernet or
  Banca Digital debit) or one word under 4 letters that is not a known short
  merchant (`KNOWN_SHORT_MERCHANTS`: UTE, OSE, BPS, DGI, KFC…), the digits are
  kept instead.
- `merchantLabelFor(rows)`: what the user sees and the Insights model echoes —
  the most recent rename, else the most common raw description (ties: most
  recent row), cleaned by `statementMerchantLabel`. A transfer's label is read off its key: the counterparty plus
  the bank concept ("TRANSFERENCIA ENVIADA 7972TT55 TRF. PLAZA- FEDERICO
  GAZZANO" → "FEDERICO GAZZANO · Transferencia enviada"). The concept stays
  because the key keeps it: a Supernet debit and the TRANSFERENCIA ENVIADA leg
  beside it name the same person but are different merchants. Deriving the
  label from the key means two keys never share a label. A key that opens
  with no known concept and is no debit-card purchase or fixed concept, or
  leaves no name, keeps the raw text. Insights matches the merchant the model
  echoes ignoring case, accents and the separator.
- **Row label (#274).** `statementLabel(description)` is the name of an
  un-renamed bank row, read off `rawMerchantKey` (never by re-parsing the raw
  text): a transfer's `NAME · Concept` (the table above, plus
  `CR. PAGO SUELDOS` → "SETA WORKSHOP SRL · Sueldo"); a debit-card
  purchase's payee in title case ("COMPRA CON TARJETA DEBITO TINTORERIA MARTINIZI, MONTEVIDEO
  TARJ: …" → "Tintoreria Martinizi"; SA/SRL/SAS in capitals, and a known short
  merchant when it is the whole payee or its first word ("UTE", not "Hair
  CUT"); capitals after `'` and `-`, and in initials ("S.A"); a payee left with fewer than two letters keeps the raw
  text); three fixed concepts matched on their exact key ("Comisión costo producto",
  "Retiro en corresponsal", "Pago de tarjeta de crédito"); anything else, every
  card row included, is the raw description. `transactionLabel(tx)` is THE name
  a row shows: the user's rename (`getUserRename`, unless it equals the raw
  description, as the AI stores) wins, else `statementLabel` (memoized by
  description: it is pure in it).
  It is derived at render and never stored, so the description, the merchant
  key, dedup fingerprints and household-rule keys are unchanged, and the
  categorizer and the AI prompt still read the raw text. A group's label adds
  " · Tarjeta de débito" to a debit-card payee (`statementMerchantLabel`; also
  Reglas del hogar), because a debit "Devoto Supermercado" and the credit-card
  one are two keys and two labels must never read the same (Mayores comercios
  would show twins, Insights would drop an ambiguous merchant). Search matches
  the label and the raw text; sorting by description orders by the label. The
  edit dialog's "Descripción visible" opens with `transactionLabel` and keeps
  its "Original:" line. `Transactions.tsx` sends `displayDescription` only when
  the field differs from that label; a name equal to the raw text or its clean
  label is the original (`isOriginalName`): under Todas it clears every similar
  row's name and the merchant-wide one, never stores a rename (the draft's
  `nameTouched` is decided once, in the dialog; Solo este on a row a live
  override names stores the typed text, or the override would keep showing). CSV/PDF export,
  `DuplicatesReview` and `SplitTransactionDialog` keep the raw text.
- `npx vite-node scripts/merchant-groups.ts [paths…]` prints, for Santander
  CSVs or Tatu's own CSV export, every key that merges several variants.

**Recurring charges** (Insights' `recurringCharges`, `detectRecurringCharges`
in `insight-data.ts`, #59): per merchant key, over counted expenses minus
installment rows (`Cuota N M` — a purchase being paid off, not a cancellable
subscription), a charge is _in band_ when it is within ±15% of the median of
all the merchant's charges. The merchant is recurring when ≥ 75% of its
charges are in band and the in-band charges fall in ≥ 3 distinct months.
`approxAmount` is the median of the in-band charges and `monthsSeen`/`cadence`
come from them; `lastSeenMonth` is the latest charge of any amount, so a price
rise doesn't read as a lapse. `npx vite-node scripts/recurring-diff.ts
[--home UYU|USD] [--fx 40.5] [paths…]` prints, per merchant key, what the old
rules (main; #120) and the current one detect on a Santander CSV or Tatu export
(`scripts/fixtures/recurring-12mo.csv` is a synthetic 12-month example).

**Category changes** (Insights' `categoryChanges`, #239): the same numbers
as the old "Qué cambió" card showed (ADR-0008 removed the card) — `categoryChanges` in
`category-changes.ts`, rounded to cents — so Insights can say a category grew
or shrank. It follows Resumen's rule exactly: today's month is in progress
(`InsightInputOptions.now`, default the clock; tests pass it). The hashed
input holds only results, no date, but it changes when the month rolls over,
which is right: a new month became complete. `Insights.tsx` rebuilds the input
when today's month rolls over, so the cache reads as
stale on the 1st even with no data change. Hogar computes them over the
household rows only, with completeness judged from every row (`coverage`). The model may quote
`current`, `median` and `delta` (`knownAmounts` accepts them; a drop's
`delta` only without its minus sign, never 0), not `pctChange`. `delta` and
`pctChange` are computed from the rounded `current` and `median`, so the four
agree.

**Export** (`services/export/export.ts`) writes exactly the rows it is given
and returns how many it wrote. Configuración exports every row (a full
backup, split parents and ignored rows included); Movimientos exports the
rows on screen (`filteredTransactions`, so ignored rows only with "show
ignored" on). Both CSV and PDF end with a `cuenta_en_totales` column (`1` /
`0`, from `countsTowardTotals`): summing the `1` rows gives the app's totals,
because a split parent is `0` and its parts are `1`. After it comes `hogar`
(`si` / `no` from `rowHouseholdView`, empty for rows that are
not counted expenses); the callers pass the user's household rules
(`currentHouseholdRules()`). PDF prints an HTML
report (every interpolated string HTML-escaped) from a hidden same-origin
iframe, not a popup — `window.open` with `noopener` returns `null` (#179). If
the frame can't be written or printed, the export throws a `UserFacingError`
and Configuración shows it instead of a success toast.

## Writes: the repository port

Every write goes through a `Repository` bound to one signed-in user
(`src/services/repository/repository.ts`, #119). There is no ambient session:
`App` receives `createRepository: (userId) => Repository` as a prop, builds
the signed-in user's repository once per user id (a token refresh's new
session object does not rebuild it; the Supabase client sends the current
token itself) and hands it to
`useUserWorkspace`, `useTransactionHandlers`, the views that save rules,
Insights (its cache: `loadInsights` / `saveInsights`, one row per mode) and Configuración
("reset all data": `resetAll`, through `resetWorkspace`). `main.tsx` passes
`createSupabaseRepository`; tests use `createInMemoryRepository` (same
chunking, plus fault injection and `hold` for races), and the App suites a
`createFakeBackend()` (`src/test/fake-backend.ts`) holding one per user.

Auth is a port too (`src/services/auth/auth-port.ts`): `App` receives
`auth: AuthPort` (`supabaseAuth` in `main.tsx`, `createInMemoryAuth` in
tests) and `useAuthSession(auth)` is its only user. Only the two Supabase
adapters import `services/supabase/*` at runtime;
`src/services/supabase-boundary.test.ts` fails the build otherwise (it also keeps the `@supabase/*` SDK inside `services/supabase/`). The mutations are tested at their own interface, in
`src/services/mutations/transaction-mutations.test.ts`; the hook's test
covers only the binding (signed out, current repository, argument
pass-through, error clearing). `hydrateWorkspace` loads, and preferences
save, through the same port.

Transaction writes live in `src/services/mutations/transaction-mutations.ts`.
Each one works out one `TransactionPatch` per row — a key that is absent
leaves the column alone, `null` clears it — sends it through the repository,
then applies the same patch to the store for exactly the rows the server
confirmed. The rule is **screen mirrors database**:

| Write                                                                                      | Requests                                                                                                                                                                       | When some fail                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Edits, bulk categorize / tag, apply-scope rows, auto-categorize, rule applied to past rows | Rows with identical patches grouped; one `update(...).in('transaction_id', ≤100 ids)` each (atomic)                                                                            | Chunks settle independently (at most 4 in flight). Saved chunks are applied; `PartialWriteError` "Se actualizaron N de M — reintentar"; retry re-sends only the rest.                                                                |
| Delete                                                                                     | Soft delete (chunked as above), then hard delete of split parts                                                                                                                | Same; "Se eliminaron N de M". The removed rows keep their undo; leftover parts stay visible and the retry deletes them.                                                                                                              |
| Undo delete                                                                                | Restore, chunked                                                                                                                                                               | Same; "Se restauraron N de M". Bound to the user who deleted.                                                                                                                                                                        |
| Import                                                                                     | Sequential 500-row INSERT chunks                                                                                                                                               | Stops at the first failure — see [Import](#import).                                                                                                                                                                                  |
| Split                                                                                      | Insert the parts (never upsert: another device's parts with the same ids fail the insert, untouched), then set only the parent's `is_split_parent` (if live and not split yet) | Insert conflict: refused, nothing written. Mark fails: this split's parts deleted, flag cleared only if no parts remain. That fails too: parent and parts both shown (never a split parent without parts, which no list could show). |
| Unsplit                                                                                    | Clear the parent's flag, then delete every part pointing at it (not just the ones this device knows)                                                                           | Delete fails: parent marked again (if parts remain). That fails too: parent and parts both shown.                                                                                                                                    |

A row a successful chunk did not return (gone from the server) is
`missing`, not `failed`: it is never retried, and the message says to
reload.

**Account switches.** After every await, before touching anything in
memory, a write checks `isWorkspaceOwner(repository.userId)`
(`stores/workspace-state.ts`). If another user signed in meanwhile, nothing
lands in their store and the write ends with a `WorkspaceChangedError`; the
server change stays with the user who made it. Undo and retry closures keep
the repository that did the write and refuse before sending anything once
it is no longer the signed-in user's. The rule stores (custom patterns,
custom categories) refuse to start for a repository whose user isn't loaded
and skip their rollback after a switch.

## Persistence boundaries

| Data                                                                                           | Store of record                                                                                                                                                                  | In memory                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Transactions                                                                                   | Supabase `transactions` (soft delete via `is_deleted` / `deleted_at`; split parts hard-deleted)                                                                                  | Zustand `transactionStore`, no persist middleware                                                                                                                                                                |
| Description overrides, merchant overrides, household rules, custom patterns, custom categories | Supabase `description_overrides`, `category_overrides`, `household_rules`, `custom_patterns`, `custom_categories`                                                                | Module-level state in their services, replaced on sync; edits also write through to Supabase                                                                                                                     |
| Household choice, per row, per merchant and per category                                       | Supabase `transactions.household`, `household_rules` (one row per merchant key) and `custom_categories.is_household` (nullable: null = follow the category / the seeded default) | Row: `Transaction.household` in `transactionStore`; merchant: `household-rules-store.ts` (replaced on every write; `useHouseholdRules` subscribes); category: `CustomCategory.isHousehold` in the category store |
| Preferences, including the Claude API key                                                      | Supabase `user_preferences`                                                                                                                                                      | `workspaceStore` preferences; the AI config in `ai-config.ts`, derived from them                                                                                                                                 |
| Import audit                                                                                   | Supabase `import_runs`                                                                                                                                                           | Not loaded                                                                                                                                                                                                       |
| Insights cache                                                                                 | Supabase `ai_insights` (Todo) and `ai_household_insights` (Hogar mode, #251), one row per user in each, via `repository.loadInsights(mode)` / `saveInsights(row, mode)`          | `Insights.tsx` state                                                                                                                                                                                             |
| Auth session                                                                                   | Supabase Auth                                                                                                                                                                    | Cached in `localStorage` under `tatu:supabase:session` (`src/services/supabase/client.ts`)                                                                                                                       |

- **Supabase is required.** There is no offline mode or local fallback;
  without a session the app shows the sign-in screen.
- **The schema is applied by hand.** `supabase/schema.sql` is the intended
  schema, and nothing in the app or CI runs it. See `supabase/README.md`.
- **Claude calls run in the browser** with the user's own key
  (`dangerouslyAllowBrowser`), both for AI enrichment (`services/ai/`) and for
  Insights (`services/insights/`). There is no backend of our own. Every call
  goes through `createClaudeClient` (`services/ai/claude-client.ts`), which
  loads the SDK on demand, returns the answer's first text block and turns
  every failure it understands into an `AiError` with a `kind` (`auth`,
  `rate_limit`, `billing`, `unavailable`, `network`, `truncated`,
  `stale_chunk`, `refused`, `bad_response`, `too_large`) and a Spanish message (a lowercase fragment the screen writes its sentence around). Anything
  else (a code bug, a 400/404 for a malformed request) is rethrown as it was.
  `aiErrorMessage` shows an `AiError`'s message and "error inesperado del
  servicio de IA" for anything else; a batch loop stops at the first failure
  that is not `retryable` (`auth`, `billing`, `stale_chunk`).
- **The household flag** is resolved by `resolveHousehold`
  (`services/household/household.ts`: the row's own choice, else the user's
  rule for its merchant, else the user's default for its category, else the
  seeded default; all from `currentHouseholdRules()`; ADR-0005). A merchant
  rule is read at resolution time and never stamped on rows: it is keyed by
  `merchantOverrideKey` (the key category rules use), kept in
  `household-rules-store.ts` (replaced on every write, loaded by
  `hydrateWorkspace`, cleared on teardown; it keeps the full records, newest
  first, for Categorías' "Reglas del hogar" list, whose delete and Deshacer
  write by key, server first) and persisted in `household_rules`.
  A split part ignores it. `applyHouseholdToSimilar` (mutations) saves the
  rule and applies it to `rowsSharingMerchantRule`: it always clears the
  similar rows' own choices, so all of them follow it (there is no future-only
  option for Hogar, ADR-0007). `forgetHouseholdRule` is the other way: it
  writes the row's shown value as its own choice (null when its category, as
  the save left it, gives the same answer), then deletes the rule through the
  store's `deleteHouseholdRuleWithSync`, keeping the other rows' own choices
  (rows that followed the rule go back to their category). The edit dialog's
  "Recordar para todos los de [comercio]" checkbox drives both (its draft
  carries one `HouseholdWrite`: none / row / rule / forget; the box is
  independent of the name/category "apply to"), and the one-click house offers
  "Aplicar a los N similares". The household toasts, offers and retries live in
  `useHouseholdWrites`. A forget whose rule delete fails after the row was
  written throws `RuleDeleteFailedError` (a `PartialWriteError`): the toast
  offers "Reintentar", whose retry replays the forget (idempotent) and is
  guarded like the other retries, comparing the row's choice with the value
  the forget wrote. A forget that succeeds toasts "Ya no se recuerda …" with
  how many rows go back to their category and "Deshacer" (puts the rule back
  with `restoreHouseholdRuleWithSync`; the row keeps its own choice).
  The household flag is not part of "which rows count"
  (`services/spending/spending-rules.ts`): callers combine the two. Writes are
  `setHousehold` (one or many rows, `services/mutations/transaction-mutations.ts`;
  the row's house, the bulk "Hogar" menu and the edit dialog with the box
  unchecked call it through `useTransactionHandlers.handleSetHousehold`),
  `applyHouseholdToSimilar` (a merchant rule and its reach; the edit dialog
  with the box checked and the toast's action call it through
  `handleApplyHouseholdToSimilar`; `forgetHouseholdRule`, the unchecked box,
  through `handleForgetHouseholdRule`; what a row shows and what a click writes
  come from `rowHouseholdView` / `nextHouseholdChoice`, so the
  three agree) and `setCategoryHouseholdWithSync` (a category's default, from the tile
  toggle in Categorías; a built-in's lives in its override row, as its ignore
  flag does; a value, or null = back to the seeded default; Sin categoría and
  Ingresos are refused, `canHaveHouseholdDefault`). The category form saves
  through `updateCustomCategoryWithSync` / `upsertBuiltinOverrideWithSync`,
  whose `CategoryUpdate.isHousehold` is a value, null (clear) or absent
  (unchanged); the form sends it only when its box was changed. Imports write
  neither column. A plain edit of a single-row category re-sends `is_household`
  only when the store already holds a value (rows that name one category
  always send it, so they converge), so edits keep working on a database that
  has not got the column yet while no default was ever set; creating a category
  writes `is_household`, and setting a household choice writes either, so apply
  `schema.sql` before the next deploy.
- **Derived state is not persisted:** inferred transfer categories, converted
  amounts, learned patterns and temporal patterns are recomputed from the
  stored data.

## Error reporting

Unexpected errors go to Sentry from a production build with `VITE_SENTRY_DSN`
set, and nowhere
otherwise (ADR-0004, `src/services/monitoring/error-reporting.ts`).
`userErrorMessage` reports every error it did not write itself. Code that
catches an error without passing it there calls `captureError(error, area)`.
Before anything is sent, the browser strips URLs down to their path, redacts
quoted values and Postgres key values from messages, and drops `extra`
and every breadcrumb except navigation. `UserFacingError` and `NeedsConfirmationError`
are never sent. An AI failure is reported only when `isUnexpectedAiError` says
so: an `AiError` of kind `bad_response`, or anything that is not an `AiError`
(except a lost connection or a stale chunk).
