// PROTOTYPE (throwaway) — dev-only bar: today's Resumen vs the new one, and
// the data it reads (example history vs your rows). Kept in localStorage so
// it survives reloads. ← / → flip the variant when nothing is focused.

import { useEffect, useSyncExternalStore } from 'react'

const KEY = 'tatu:prototype-resumen'
const EVENT = 'tatu:prototype-resumen-change'

export interface ProtoState {
  variant: 'actual' | 'nuevo'
  data: 'ejemplo' | 'mios'
}
const DEFAULT: ProtoState = { variant: 'nuevo', data: 'ejemplo' }

let cachedRaw: string | null = null
let cached: ProtoState = DEFAULT
function read(): ProtoState {
  if (!import.meta.env.DEV) return { variant: 'actual', data: 'mios' }
  const raw = localStorage.getItem(KEY)
  if (raw !== cachedRaw) {
    cachedRaw = raw
    try {
      cached = raw ? { ...DEFAULT, ...JSON.parse(raw) } : DEFAULT
    } catch {
      cached = DEFAULT
    }
  }
  return cached
}
function write(next: ProtoState) {
  localStorage.setItem(KEY, JSON.stringify(next))
  window.dispatchEvent(new Event(EVENT))
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb)
  return () => window.removeEventListener(EVENT, cb)
}

export function useProto(): ProtoState {
  return useSyncExternalStore(subscribe, read, () => DEFAULT)
}

export function PrototypeBar() {
  const state = useProto()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (
        t &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) ||
          t.isContentEditable)
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
        write({
          ...state,
          variant: state.variant === 'nuevo' ? 'actual' : 'nuevo',
        })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  if (!import.meta.env.DEV) return null
  const pill = (on: boolean) =>
    `rounded-full px-[11px] py-[4px] ${on ? 'bg-white text-black' : 'hover:bg-white/15'}`
  return (
    <div className="fixed bottom-[20px] left-1/2 z-[100] flex -translate-x-1/2 items-center gap-[6px] rounded-full bg-[#111] px-[6px] py-[5px] text-[13px] text-white shadow-2xl">
      <span className="pl-[8px] opacity-60">Prototipo</span>
      <button
        type="button"
        className={pill(state.variant === 'actual')}
        onClick={() => write({ ...state, variant: 'actual' })}
      >
        Resumen actual
      </button>
      <button
        type="button"
        className={pill(state.variant === 'nuevo')}
        onClick={() => write({ ...state, variant: 'nuevo' })}
      >
        Resumen nuevo
      </button>
      {state.variant === 'nuevo' && (
        <>
          <span className="mx-[2px] h-[16px] w-px bg-white/25" />
          <button
            type="button"
            className={pill(state.data === 'ejemplo')}
            onClick={() => write({ ...state, data: 'ejemplo' })}
          >
            Datos de ejemplo
          </button>
          <button
            type="button"
            className={pill(state.data === 'mios')}
            onClick={() => write({ ...state, data: 'mios' })}
          >
            Mis datos
          </button>
        </>
      )}
    </div>
  )
}
