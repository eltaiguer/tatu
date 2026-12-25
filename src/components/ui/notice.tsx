// A quiet line on a panel page (surface fill, small text), optionally with an
// "Importar extracto →" action: Resumen's period notices and Insights' stale
// line share it.
export function Notice({
  children,
  onImport,
}: {
  children: React.ReactNode
  onImport?: () => void
}) {
  return (
    <div className="flex items-center gap-[10px] rounded-[8px] bg-[var(--surface-2)] px-[12px] py-[8px] text-small">
      <span className="min-w-0 flex-1">{children}</span>
      {onImport && (
        <button
          type="button"
          onClick={onImport}
          className="shrink-0 font-semibold text-[var(--brand)] hover:underline"
        >
          Importar extracto →
        </button>
      )}
    </div>
  )
}
