import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import {
  keepsQueryOnReselect,
  pathForView,
  titleForView,
  viewFromPath,
} from './routes'
import { normalizeCategoryId } from './services/categories/category-aliases'
import { countsAsRow } from './services/spending/spending-rules'
import {
  filterToSearch,
  householdModeFromSearch,
  parseFilterParams,
} from './services/filters/url-filters'
import {
  resumenPeriodFromSearch,
  resumenPeriodToSearch,
  type ResumenPeriod,
} from './services/filters/resumen-period'
import { ViewSkeleton } from './components/StateSkeletons'
import { categoriesTabFromSearch } from './services/filters/categories-tab'
import { ConnectionLostState } from './components/ConnectionLostState'
import { Onboarding } from './components/Onboarding'
import { toast } from 'sonner'
import { Toaster } from './components/ui/sonner'
import { TatuLogo } from './components/TatuLogo'
import { AppSidebar, SidebarInner } from './components/AppSidebar'
import type { View } from './components/AppSidebar'
import {
  Dashboard,
  Transactions,
  Insights,
  Categories,
  Settings,
  preloadViews,
  resetFailedViews,
} from './lazy-views'
import { ViewErrorBoundary } from './components/ViewErrorBoundary'
import { ImportCSV } from './components/ImportCSV'
import { AuthCard } from './components/AuthCard'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from './components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from './components/ui/sheet'
import { Menu, Upload } from 'lucide-react'
import { Button } from './components/ui/button'
import { useStore } from 'zustand'
import { transactionStore } from './stores/transaction-store'
import {
  endSession,
  resetWorkspace,
  teardownWorkspace,
} from './stores/workspace-store'
import { useUserWorkspace } from './hooks/useUserWorkspace'
import { useAuthSession } from './hooks/useAuthSession'
import { useTransactionHandlers } from './hooks/useTransactionHandlers'
import type { AuthPort } from './services/auth/auth-port'
import type { Repository } from './services/repository/repository'
import { getFriendlyName } from './utils/user-display'

// Shown as is, not through userErrorMessage: there is nothing to retry on
// the sign-in screen, and a network failure is the likely cause.
const SIGN_OUT_FAILED_MESSAGE =
  'No se pudo cerrar la sesión en el servidor; en este dispositivo ya está cerrada.'
const SIGN_OUT_RETRY_MESSAGE =
  'No se pudo cerrar sesión. Revisá tu conexión e intentá de nuevo.'

export interface AppProps {
  /** Who is signed in (Supabase Auth in `main.tsx`, in-memory in tests). */
  auth: AuthPort
  /**
   * The persistence port for the signed-in user (Supabase in `main.tsx`,
   * in-memory in tests). Every read and write of user data goes through it.
   */
  createRepository: (userId: string) => Repository
}

function App({ auth, createRepository }: AppProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  // The URL is the source of truth for the view (refresh, back/forward and
  // links all work).
  const currentView = viewFromPath(location.pathname)
  // The review mode (`?modo=revisar`) has its own band: its loading shape
  // draws no Gastos tabs.
  const movimientosFilters =
    currentView === 'transactions' ? parseFilterParams(location.search) : null
  const inReviewMode = movimientosFilters?.reviewMode ?? false
  // Resumen's loading shape follows the URL's scale (Mes has one tile fewer).
  const resumenScale = resumenPeriodFromSearch(location.search)?.scale ?? 'year'
  // So is Movimientos' strip: one tile under the Hogar / Personal filter.
  const householdFilter = (movimientosFilters?.household ?? 'all') !== 'all'
  // And Categorías' band: its action follows the tab.
  const categoriesTab = categoriesTabFromSearch(location.search)
  const [importOpen, setImportOpen] = useState(false)
  // The summary closed into the review mode: its card owns focus, not the
  // opener the dialog would return it to (#305).
  const importOpensReview = useRef(false)
  // Back-to-sign-in is ending the session in the background.
  const [leaving, setLeaving] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // Navigates unless already there, so re-clicking the current view doesn't
  // stack duplicate history entries: a re-select replaces the entry. It keeps
  // the view's query where that holds filters (`keepsQueryOnReselect`), and
  // otherwise drops it (Resumen's period and Insights' Hogar mode go back to
  // their defaults).
  // `push` forces a PUSH even from the same view, so Movimientos remounts
  // and re-reads the link (the import dialog's, opened from Movimientos).
  function go(view: View, search = '', push = false) {
    const reselect = view === currentView
    const sameQuery = search
      ? `?${search}` === location.search
      : keepsQueryOnReselect(view) || !location.search
    if (reselect && sameQuery) return
    navigate(pathForView(view) + (search ? `?${search}` : ''), {
      replace: reselect && !push,
    })
  }

  // Movimientos writes its filters into the URL with REPLACE; only other
  // navigations (links from other views, back/forward) remount it so it
  // re-reads the filters from the URL.
  const transactionsKeyRef = useRef(location.key)
  if (navigationType !== 'REPLACE') {
    transactionsKeyRef.current = location.key
  }

  const handleTransactionFiltersChange = useCallback(
    (search: string) => {
      const next = search ? `?${search}` : ''
      if (next === location.search) return
      navigate({ pathname: location.pathname, search: next }, { replace: true })
    },
    [location.pathname, location.search, navigate]
  )

  // Insights' Hogar mode is `/insights?hogar=si`, written with REPLACE like
  // the Movimientos filters; any other value reads as Todo. Read on Insights
  // only: Resumen has no mode (its Hogar | Personal split is always shown) and
  // Movimientos' own `hogar` filter is another thing.
  const householdMode =
    currentView === 'insights' && householdModeFromSearch(location.search)

  // Resumen's period (`/?periodo=2025`, `/?periodo=2026-03`) is written with
  // REPLACE too. Anything unreadable or outside the data falls back inside
  // Dashboard; nothing writes the URL on mount.
  const resumenPeriod = useMemo(
    () =>
      currentView === 'overview'
        ? resumenPeriodFromSearch(location.search)
        : undefined,
    [currentView, location.search]
  )
  const handleResumenPeriodChange = useCallback(
    (period: ResumenPeriod) => {
      navigate(
        {
          pathname: location.pathname,
          search: resumenPeriodToSearch(period),
        },
        { replace: true }
      )
    },
    [location.pathname, navigate]
  )

  useEffect(() => {
    window.scrollTo(0, 0)
    document.title = titleForView(currentView)
  }, [currentView])
  const {
    session,
    setSession,
    authSubmitting,
    setAuthSubmitting,
    authError,
    setAuthError,
    authNotice,
    setAuthNotice,
    email,
    setEmail,
    password,
    setPassword,
    authMode,
    setAuthMode,
    handleAuth,
    handlePasswordReset,
    handlePasswordUpdate,
    clearPasswordResetModeFromUrl,
    keepMessagesThroughNextLoad,
    clearMessagesForLoad,
  } = useAuthSession(auth)

  // The signed-in user's repository (#119): every read and write goes
  // through it. One per user: a token refresh hands us a new session object
  // for the same user, which must not rebuild it (Insights would refetch its
  // cache). The repository is bound to the user, not to the token: the
  // Supabase client sends the current token itself.
  const userId = session?.user.id ?? null
  const repository = useMemo(
    () => (userId ? createRepository(userId) : null),
    [userId, createRepository]
  )

  // Signed in: fetch every view's chunk now, while the first sync runs, so
  // switching views never waits on the network. A failure here is retried
  // by the view itself when it renders.
  const signedIn = Boolean(session)
  useEffect(() => {
    if (signedIn) preloadViews().catch(() => {})
  }, [signedIn])

  // Get transactions from store
  const transactions = useStore(transactionStore, (state) => state.transactions)

  // Same rows Categorías' "Sin categoría" counts and its link opens.
  const uncategorizedCount = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          countsAsRow(tx) &&
          normalizeCategoryId(tx.category) === 'uncategorized'
      ).length,
    [transactions]
  )

  const {
    status: syncStatus,
    refetch,
    theme,
    isDark,
    setTheme,
    preferredCurrency,
    setPreferredCurrency,
    fxRate,
    setFxRate,
    claudeApiKey,
    setClaudeApiKey,
    aiEnabled,
    setAiEnabled,
    aiModel,
    setAiModel,
  } = useUserWorkspace({
    repository,
    // Nothing loads while the auth screen is shown over a live session.
    paused: authMode === 'reset' || leaving,
    onHydrateStart: clearMessagesForLoad,
  })

  // The sidebar switch offers the opposite of what is showing, whatever the
  // saved choice (even 'auto').
  const toggleTheme = useCallback(
    () => setTheme(isDark ? 'light' : 'dark'),
    [isDark, setTheme]
  )

  // Signs out and goes back to the sign-in screen. If the request fails but
  // the session is gone from this device, leave anyway and say the server
  // may not know; if the session could not be removed at all (offline), the
  // user is still signed in: stay, and let them retry.
  async function handleSignOut() {
    setAuthSubmitting(true)
    const ended = await endSession(auth)
    if (ended === 'still-signed-in') {
      setAuthError(SIGN_OUT_RETRY_MESSAGE)
      setAuthSubmitting(false)
      return
    }
    clearPasswordResetModeFromUrl()
    setSession(null)
    setAuthMode('signin')
    navigate('/', { replace: true })
    setImportOpen(false)
    setAuthNotice('')
    if (ended === 'local-only') {
      setAuthError(SIGN_OUT_FAILED_MESSAGE)
    } else {
      setAuthError('')
      toast('Sesión cerrada')
    }
    setAuthSubmitting(false)
  }

  // Deletes on the server first and clears local state only once that
  // succeeded (see resetWorkspace).
  async function handleResetAllData() {
    if (repository) await resetWorkspace(repository, refetch)
    else teardownWorkspace()
  }

  // Leaves the new-password screen. The sign-in screen shows at once
  // (`leaving` keeps it up while the session still exists); the session
  // ends in the background, in the usual order — pending preference saves,
  // sign-out, teardown — and the auth event clears the session. If it could
  // not be removed at all, the user is still signed in and is told so.
  function handleBackToSignIn() {
    setAuthMode('signin')
    setPassword('')
    setAuthError('')
    setAuthNotice('')
    clearPasswordResetModeFromUrl()
    // The sign-in form stays disabled until the session has ended: a sign-in
    // submitted meanwhile would be ended by the pending sign-out.
    setLeaving(true)
    setAuthSubmitting(true)
    void endSession(auth).then((ended) => {
      if (ended === 'still-signed-in') {
        // Back in the app, which loads again: keep the message through it.
        keepMessagesThroughNextLoad()
        setAuthError(SIGN_OUT_RETRY_MESSAGE)
      }
      setSession(auth.getSession())
      setLeaving(false)
      setAuthSubmitting(false)
    })
  }

  function navigateToTransactions(
    filter: import('./models').TransactionsFilter,
    push = false
  ) {
    go('transactions', filterToSearch(filter), push)
  }

  const {
    handleTransactionsImported,
    handleUpdateTransaction,
    handleDeleteTransaction,
    handleRestoreTransactions,
    handleSplitTransaction,
    handleSetHousehold,
    handleSetExcludedFromTotals,
    handleApplyHouseholdToSimilar,
    handleForgetHouseholdRule,
    handleUnsplitTransaction,
    handleBulkCategorizeTransactions,
    handleRestoreCategories,
    handleBulkDeleteTransactions,
    handleBulkTagTransactions,
    handleAutoCategorizeTransactions,
    handleApplyPatternToPast,
  } = useTransactionHandlers({
    repository,
    setError: setAuthError,
  })

  if (!session || authMode === 'reset' || leaving) {
    return (
      <main className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="w-full max-w-md bg-card border border-border rounded-xl p-6 space-y-4">
          <div>
            <TatuLogo size="md" />
            {/* The page's h1, kept at the h2 size it always had. */}
            <h1 className="mt-4 mb-1 text-[length:var(--text-2xl)] leading-[1.3] tracking-[-0.01em]">
              {authMode === 'reset'
                ? 'Elegí una nueva contraseña'
                : 'Ingresar a Tatú'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {authMode === 'reset'
                ? 'Este cambio se aplica a tu cuenta de Tatú.'
                : 'Tu información se guarda de forma segura en tu cuenta.'}
            </p>
          </div>
          <AuthCard
            mode={authMode}
            email={email}
            password={password}
            authError={authError}
            authNotice={authNotice}
            authSubmitting={authSubmitting}
            onEmailChange={setEmail}
            onPasswordChange={setPassword}
            onSignIn={() => {
              if (!leaving) void handleAuth('signin')
            }}
            onSignUp={() => {
              if (!leaving) void handleAuth('signup')
            }}
            onResetPassword={() => {
              if (!leaving) void handlePasswordReset()
            }}
            onUpdatePassword={() => {
              void handlePasswordUpdate()
            }}
            onBackToSignIn={handleBackToSignIn}
          />
        </div>
      </main>
    )
  }

  return (
    <div className="flex min-h-[100vh] bg-[var(--bg)]">
      {/* Skip link: the first Tab stop, so keyboard users can jump past the
          sidebar. Focus moves by hand — a "#main" href would put a hash in
          the URL, which the password-recovery flow reads. */}
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main')?.focus()
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:rounded-[var(--radius-md)] focus:bg-[var(--surface)] focus:px-4 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-[var(--text)] focus:shadow-[var(--shadow-lg)] focus:outline-2 focus:outline-[var(--brand)]"
      >
        Saltar al contenido
      </a>
      {/* Sidebar (desktop only — hidden on mobile via CSS) */}
      <AppSidebar
        view={currentView}
        onNavigate={(v) => go(v)}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onSignOut={() => {
          void handleSignOut()
        }}
        session={session}
        uncategorizedCount={uncategorizedCount}
        supabaseEnabled={true}
      />

      {/* Mobile nav sheet */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent
          side="left"
          className="w-[min(288px,85vw)] border-r border-r-[var(--border)] bg-[var(--surface)] p-0"
        >
          <SheetTitle className="sr-only">Menú de navegación</SheetTitle>
          <SheetDescription className="sr-only">
            Navegación principal de la aplicación
          </SheetDescription>
          <SidebarInner
            view={currentView}
            onNavigate={(v) => {
              go(v)
              setMobileMenuOpen(false)
            }}
            isDark={isDark}
            onToggleTheme={toggleTheme}
            onSignOut={() => {
              void handleSignOut()
              setMobileMenuOpen(false)
            }}
            session={session}
            uncategorizedCount={uncategorizedCount}
            supabaseEnabled={true}
          />
        </SheetContent>
      </Sheet>

      {/* Main content */}
      <main
        id="main"
        tabIndex={-1}
        className="ml-[var(--sidebar-w,220px)] min-w-0 flex-1 overflow-x-clip outline-none"
      >
        {/* Mobile sticky header */}
        <header className="md:hidden sticky top-0 z-40 flex items-center gap-3 h-[56px] px-[16px] py-0 bg-[var(--surface)] border-b border-b-[var(--border)]">
          <button
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Abrir menú"
            aria-expanded={mobileMenuOpen}
            className="grid shrink-0 cursor-pointer place-items-center rounded-[8px] border-none bg-transparent bg-none p-[8px] text-[var(--text-muted)]"
          >
            <Menu size={20} />
          </button>
          <span className="font-[family-name:var(--font-display)] text-[20px] font-semibold tracking-[-0.02em]">
            Tatú
          </span>
        </header>

        <div className="px-4 pb-20 md:px-6 max-w-[1600px] mx-auto my-0">
          {authError && (
            <p className="text-sm mt-6 mb-4 text-[var(--neg)]" role="alert">
              {authError}
            </p>
          )}
          {authNotice && (
            <p
              className="text-sm mt-6 mb-4 text-[var(--text-muted)]"
              role="status"
            >
              {authNotice}
            </p>
          )}

          {syncStatus === 'loading' ? (
            <ViewSkeleton
              view={currentView}
              reviewMode={inReviewMode}
              resumenScale={resumenScale}
              householdFilter={householdFilter}
              categoriesTab={categoriesTab}
            />
          ) : syncStatus === 'error' ? (
            <div className="pt-6">
              <ConnectionLostState onRetry={refetch} />
            </div>
          ) : (
            <ViewErrorBoundary
              resetKey={currentView}
              onReset={resetFailedViews}
            >
              <Suspense
                fallback={
                  <ViewSkeleton
                    view={currentView}
                    reviewMode={inReviewMode}
                    resumenScale={resumenScale}
                    householdFilter={householdFilter}
                    categoriesTab={categoriesTab}
                  />
                }
              >
                {currentView === 'overview' && transactions.length === 0 && (
                  <div className="pt-6">
                    <Onboarding
                      onImport={() => setImportOpen(true)}
                      userName={getFriendlyName(session) || undefined}
                    />
                  </div>
                )}
                {currentView === 'overview' && transactions.length > 0 && (
                  <Dashboard
                    transactions={transactions}
                    onNavigateToImport={() => setImportOpen(true)}
                    onNavigateToCategories={() => go('categories')}
                    onNavigateToTransactions={navigateToTransactions}
                    homeCurrency={preferredCurrency}
                    fxRate={fxRate}
                    onSetHomeCurrency={setPreferredCurrency}
                    onSetFxRate={setFxRate}
                    period={resumenPeriod}
                    onPeriodChange={handleResumenPeriodChange}
                  />
                )}
                {currentView === 'transactions' &&
                  transactions.length === 0 && (
                    <div className="flex min-h-[320px] flex-col items-center justify-center gap-[16px] px-[24px] pt-[72px] pb-[48px] text-center">
                      <Upload size={40} className="text-[var(--text-faint)]" />
                      <div>
                        <p className="mb-[6px] text-[16px] font-semibold">
                          No hay movimientos
                        </p>
                        <p className="mx-auto my-0 max-w-[280px] text-[14px] text-[var(--text-muted)]">
                          Importá tu primer extracto CSV de Santander para
                          empezar a ver tus movimientos.
                        </p>
                      </div>
                      <Button onClick={() => setImportOpen(true)}>
                        <Upload size={16} />
                        Importar CSV
                      </Button>
                    </div>
                  )}
                {currentView === 'transactions' && transactions.length > 0 && (
                  <Transactions
                    key={transactionsKeyRef.current}
                    transactions={transactions}
                    initialFilters={parseFilterParams(location.search)}
                    onFiltersChange={handleTransactionFiltersChange}
                    onImport={() => setImportOpen(true)}
                    homeCurrency={preferredCurrency}
                    fxRate={fxRate}
                    repository={repository}
                    onUpdateTransaction={handleUpdateTransaction}
                    onRestoreCategories={handleRestoreCategories}
                    onDeleteTransaction={handleDeleteTransaction}
                    onRestoreTransactions={handleRestoreTransactions}
                    onReload={refetch}
                    onGoToOverview={() => go('overview')}
                    onAutoCategorizeTransactions={
                      handleAutoCategorizeTransactions
                    }
                    onBulkCategorize={handleBulkCategorizeTransactions}
                    onBulkDelete={handleBulkDeleteTransactions}
                    onBulkTag={handleBulkTagTransactions}
                    onSplitTransaction={handleSplitTransaction}
                    onUnsplitTransaction={handleUnsplitTransaction}
                    onSetHousehold={handleSetHousehold}
                    onSetExcludedFromTotals={handleSetExcludedFromTotals}
                    onApplyHouseholdToSimilar={handleApplyHouseholdToSimilar}
                    onForgetHouseholdRule={handleForgetHouseholdRule}
                  />
                )}
                {currentView === 'insights' && repository && (
                  <Insights
                    transactions={transactions}
                    homeCurrency={preferredCurrency}
                    fxRate={fxRate}
                    repository={repository}
                    aiEnabled={aiEnabled}
                    claudeApiKey={claudeApiKey}
                    onNavigateToTransactions={navigateToTransactions}
                    onNavigateToSettings={() => go('settings')}
                    onNavigateToImport={() => setImportOpen(true)}
                    householdMode={householdMode}
                    onNavigateToCategories={() => go('categories')}
                    onApplyHouseholdToSimilar={handleApplyHouseholdToSimilar}
                  />
                )}
                {currentView === 'categories' && (
                  <Categories
                    transactions={transactions}
                    homeCurrency={preferredCurrency}
                    fxRate={fxRate}
                    onNavigateToTransactions={navigateToTransactions}
                    onApplyPatternToPast={handleApplyPatternToPast}
                    repository={repository}
                  />
                )}
                {currentView === 'settings' && (
                  <Settings
                    theme={theme}
                    onSetTheme={setTheme}
                    preferredCurrency={preferredCurrency}
                    onSetCurrency={setPreferredCurrency}
                    fxRate={fxRate}
                    onSetFxRate={setFxRate}
                    session={session}
                    repository={repository}
                    supabaseEnabled={true}
                    onSignOut={() => {
                      void handleSignOut()
                    }}
                    onImport={() => setImportOpen(true)}
                    transactions={transactions}
                    onResetAllData={handleResetAllData}
                    onBulkDelete={handleBulkDeleteTransactions}
                    onRestoreTransactions={handleRestoreTransactions}
                    claudeApiKey={claudeApiKey}
                    onSetClaudeApiKey={setClaudeApiKey}
                    aiEnabled={aiEnabled}
                    onSetAiEnabled={setAiEnabled}
                    aiModel={aiModel}
                    onSetAiModel={setAiModel}
                  />
                )}
              </Suspense>
            </ViewErrorBoundary>
          )}
        </div>
      </main>

      {/* Import Dialog */}
      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          if (!open) setImportOpen(false)
        }}
      >
        <DialogContent
          size="wide"
          onCloseAutoFocus={(event) => {
            if (!importOpensReview.current) return
            importOpensReview.current = false
            event.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle>Importar extractos</DialogTitle>
            <DialogDescription>
              CSV de Santander Uruguay: tarjeta, caja de ahorro en $U y en US$.
              Podés subir varios a la vez.
            </DialogDescription>
          </DialogHeader>
          {/* One per user: a user change under the dialog cancels its batch. */}
          <ImportCSV
            key={userId}
            transactions={transactions}
            onViewTransactions={(filter) => {
              importOpensReview.current = Boolean(filter.reviewMode)
              setImportOpen(false)
              navigateToTransactions(filter, true)
            }}
            onTransactionsImported={handleTransactionsImported}
          />
        </DialogContent>
      </Dialog>

      <Toaster />
    </div>
  )
}

export default App
