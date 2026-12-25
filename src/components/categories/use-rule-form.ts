import { useCallback, useEffect, useRef, useState } from 'react'
import { Category } from '../../models'
import { normalizeCategoryId } from '../../services/categories/category-aliases'
import type {
  CustomPattern,
  MatchType,
} from '../../services/categorizer/custom-patterns'

export type ApplyScope = 'future_only' | 'past_and_future'

export interface RuleDraft {
  pattern: string
  matchType: MatchType
  category: string
  description: string
  applyScope: ApplyScope
}

export const EMPTY_RULE_DRAFT: RuleDraft = {
  pattern: '',
  matchType: 'contains',
  category: Category.Groceries,
  description: '',
  applyScope: 'future_only',
}

// The rule form of Reglas automáticas, with ONE owner (the view): the band's
// "Nueva regla" opens it, the table renders it and saves it. `generation` is
// bumped whenever a form opens, closes or is discarded, so a save or delete
// that finishes late can tell the form it started from is gone; leaving the
// tab discards the form (and bumps it) so a dead table's late finish never
// touches a newer form.
export function useRuleForm() {
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState<RuleDraft>(EMPTY_RULE_DRAFT)
  const generation = useRef(0)
  const focusNewRuleButton = useRef(false)
  // The band's "Nueva regla" button: focus returns to it when the form closes.
  const newRuleButtonRef = useRef<HTMLButtonElement>(null)

  // Focus follows the form: into the pattern when it opens, back to the
  // button when it closes.
  useEffect(() => {
    if (open) {
      document.getElementById('pattern-text')?.focus()
    } else if (focusNewRuleButton.current) {
      focusNewRuleButton.current = false
      newRuleButtonRef.current?.focus()
    }
  }, [open, editingId])

  // Stable: refs and state setters only, so an effect may depend on `discard`.
  const reset = useCallback((focusButton: boolean) => {
    generation.current += 1
    focusNewRuleButton.current = focusButton
    setOpen(false)
    setEditingId(null)
    setDraft(EMPTY_RULE_DRAFT)
  }, [])
  const discard = useCallback(() => reset(false), [reset])

  return {
    open,
    editingId,
    draft,
    setDraft,
    generation,
    newRuleButtonRef,
    openNew() {
      generation.current += 1
      setEditingId(null)
      setDraft(EMPTY_RULE_DRAFT)
      setOpen(true)
    },
    openEdit(rule: CustomPattern) {
      generation.current += 1
      setEditingId(rule.id)
      setDraft({
        pattern: rule.pattern,
        matchType: rule.matchType,
        // A stored rule can hold a legacy id; the select only knows current ones.
        category: normalizeCategoryId(rule.category),
        description: rule.description ?? '',
        applyScope: 'future_only',
      })
      setOpen(true)
    },
    close: () => reset(true),
    // Leaving the tab: drop the form without moving focus.
    discard,
  }
}

export type RuleFormState = ReturnType<typeof useRuleForm>
