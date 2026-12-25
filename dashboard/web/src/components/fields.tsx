// Fields to fill in.
import type { PropsWithChildren, ReactNode } from 'react'

export const INPUT = 'w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1 text-sm text-neutral-100 placeholder:text-neutral-500 hover:border-neutral-600 focus-visible:border-neutral-400'
export function Field({ label, hint, children }: PropsWithChildren<{ label: string; hint?: ReactNode }>) {
  return (
    <label className="grid gap-1 text-xs">
      <span className="text-neutral-400">{label}</span>
      {children}
      {hint && <span className="text-neutral-500">{hint}</span>}
    </label>
  )
}
type Num = { value: string; onChange: (v: string) => void; min?: number; max?: number; step?: number | 'any'; placeholder?: string }
/** Keeps what is typed as text, so an unfinished number is not lost. */
export const NumberInput = ({ onChange, step = 'any', ...rest }: Num) => <input {...rest} type="number" inputMode="decimal" step={step} className={INPUT} onChange={(e) => onChange(e.currentTarget.value)} />
