// The one choice of account: the normal $100,000 one, or a prop plan. Firms open on click, one line per type of plan with its sizes as buttons.
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { nearest, planFor, usd, useApp, versionsOf, type Plan, type PlanRules } from '../app'
import { priceText, READY } from '../all-data'

/** Type and size. The project's own Topstep 50K is the Trading Combine; the Vest accounts have no types. */
const typeOf = (p: Plan) => p.family ?? p.plan ?? (p.inst ? 'Instant' : 'Trading Combine')
const sizeOf = (p: Plan) => p.size ?? (p.name.replace(p.firm, '').trim().replace(/^(?=\d)/, '$') || p.name)
const terms = (p: Plan) => (p.inst || p.instant ? 'funded at once' : `target ${usd(p.goal)}${(p.rounds ?? 1) > 1 ? ` in ${p.rounds} rounds` : ''}`) + `, floor ${usd(-p.loss)}`
// The project's own Topstep 50K carries no rules; these are the fees in design/funded.js.
const TS50 = `${priceText({ price: 49, monthly: true, act: 149 } as PlanRules)}, or $95 a month without activation`
const price = (p: Plan) => (p.id === READY && !p.rules ? TS50 : p.priced === false ? 'price unknown' : p.rules?.ss ? priceText(p.rules.ss) : p.fee ? `${usd(p.fee)} once` : '')

type Line = { firm: string; plans: Plan[] } & ({ kind: 'live' } | { kind: 'firm'; open: boolean } | { kind: 'type'; type: string })
const words = (t: string) => t.toLowerCase().replace(/[$,()]/g, '').split(/\s+/).filter(Boolean)

export function AccountPicker() {
  const { catalog, set, plan, change } = useApp()
  const [open, setOpen] = useState(false), [query, setQuery] = useState(''), [firm, setFirm] = useState<string | null>(null), [on, setOn] = useState<[number, number]>([0, 0])
  const box = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null), id = useId()
  const live = set.acc === 'live', asked = words(query), searching = asked.length > 0
  // Versions of one account share a button. It stands for the version closest to the switches set now.
  const one = (list: Plan[]) => [...new Set(list.map((p) => nearest(versionsOf(list, p), plan.opts)))]
  const lines = useMemo((): Line[] => {
    // "50" finds $50K and not $150K: every word has to begin a word of the plan.
    const fits = (t: string) => { const has = words(t); return asked.every((w) => has.some((h) => h.startsWith(w))) }
    return [
      ...(fits('$100,000 $100K live normal account') ? [{ kind: 'live', firm: '', plans: [] } as Line] : []),
      ...[...new Set(catalog.firms.map((p) => p.firm))].flatMap((f) => {
        const all = catalog.firms.filter((p) => p.firm === f), plans = searching ? all.filter((p) => fits(`${p.name} ${p.plan ?? typeOf(p)} ${sizeOf(p)} ${p.inst || p.instant ? 'instant funded' : 'evaluation'}`)) : all
        const show = searching || f === firm
        return plans.length ? [{ kind: 'firm', firm: f, plans, open: show } as Line, ...(show ? [...new Set(plans.map(typeOf))].map((type): Line => ({ kind: 'type', firm: f, type, plans: one(plans.filter((p) => typeOf(p) === type)) })) : [])] : []
      }),
    ]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalog, query, firm, plan])
  const at = lines[on[0]], col = at ? Math.min(on[1], Math.max(0, at.plans.length - 1)) : 0, pointed = at?.kind === 'type' ? at.plans[col] : null
  useEffect(() => {
    if (!open) return
    const out = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    addEventListener('pointerdown', out)
    return () => removeEventListener('pointerdown', out)
  }, [open])
  useEffect(() => { if (open) list.current?.querySelector('[data-on=true]')?.scrollIntoView({ block: 'nearest' }) }, [open, on, firm])
  const show = () => {
    setQuery('')
    setFirm(live ? null : plan.firm)
    if (live) setOn([0, 0])
    else {
      const type = typeOf(plan), all = catalog.firms.filter((p) => p.firm === plan.firm), firms = [...new Set(catalog.firms.map((p) => p.firm))]
      setOn([2 + firms.indexOf(plan.firm) + [...new Set(all.map(typeOf))].indexOf(type), one(all.filter((p) => typeOf(p) === type)).findIndex((p) => p.id === plan.id)])
    }
    setOpen(true)
  }
  const close = () => { setOpen(false); button.current?.focus() }
  const pick = (p: Plan | null) => { change(p ? { acc: 'prop', plan: p.id } : { acc: 'live' }); close() }
  const toggle = (f: string) => {
    const next = firm === f ? null : f, firms = [...new Set(catalog.firms.map((p) => p.firm))]
    setFirm(next)
    setOn([1 + firms.indexOf(f), 0])
  }
  const key = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key], side = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (step && lines.length) {
      e.preventDefault()
      let i = on[0]
      do i = (i + step + lines.length) % lines.length
      while (searching && lines[i].kind === 'firm')
      setOn([i, col])
    } else if (side && at?.kind === 'firm' && !searching) {
      e.preventDefault()
      if (at.open !== side > 0) toggle(at.firm)
    } else if (side && at?.kind === 'type') { e.preventDefault(); setOn([on[0], Math.max(0, Math.min(at.plans.length - 1, col + side))]) }
    else if (e.key === 'Enter') {
      e.preventDefault()
      if (at?.kind === 'live') pick(null)
      else if (at?.kind === 'firm') { if (!searching) toggle(at.firm) }
      else if (pointed) pick(pointed)
    } else if (e.key === 'Escape') close()
    else if (e.key === 'Tab') setOpen(false)
  }
  const type = (q: string) => {
    setQuery(q)
    // The first match that can be chosen, which is below the name of its firm.
    setOn([words(q).length && !words(q).every((w) => ['100000', '100k', 'live', 'normal', 'account'].some((h) => h.startsWith(w))) ? 1 : 0, 0])
  }
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-haspopup="grid" aria-expanded={open} aria-label={`Account: ${live ? '$100,000 live account' : `${plan.firm} ${typeOf(plan)} ${sizeOf(plan)}`}`} onClick={() => (open ? setOpen(false) : show())}
        className="w-full rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-left transition-colors hover:border-neutral-600">
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-base font-semibold text-neutral-50">{live ? '$100,000 live account' : `${plan.firm} ${sizeOf(plan)}`}</span>
          <svg width="10" height="6" fill="none" stroke="var(--color-neutral-500)" strokeWidth="1.5" aria-hidden="true"><path d="m1 1 4 4 4-4" /></svg>
        </span>
        {!live && !plan.inst && <span className="block truncate text-xs text-neutral-200" title={plan.plan ?? typeOf(plan)}>{typeOf(plan)}{plan.opts && `, ${price(plan)}`}</span>}
        <span className="block text-xs text-pretty text-neutral-400">{live ? 'Own money, no prop rules' : terms(plan)}</span>
      </button>
      {open && (
        <div className="absolute top-full left-0 z-30 mt-1 w-[27rem] rounded-md border border-neutral-700 bg-neutral-900 shadow-lg shadow-black/30">
          <input autoFocus role="combobox" aria-label="Search accounts" aria-expanded="true" aria-controls={id} aria-activedescendant={`${id}-${on[0]}-${col}`} placeholder="Search firm, plan or size" value={query}
            onChange={(e) => type(e.target.value)} onKeyDown={key} className="w-full rounded-t-md border-b border-neutral-800 bg-transparent px-3 py-2 text-sm text-neutral-100 outline-none placeholder:text-neutral-500" />
          <div ref={list} id={id} role="grid" aria-label="Accounts" className="max-h-[min(28rem,60vh)] overflow-y-auto p-1">
            {lines.map((l, i) => {
              const here = i === on[0], point = () => !here && setOn([i, 0]), row = 'flex w-full items-center gap-3 rounded px-2 text-left text-sm '
              if (l.kind === 'live') return (
                <div key="live" role="row">
                  <button type="button" tabIndex={-1} role="gridcell" id={`${id}-${i}-0`} aria-selected={live} data-on={here} onPointerMove={point} onClick={() => pick(null)} className={row + 'justify-between py-1.5 ' + (here ? 'bg-neutral-800 ' : '') + (live ? 'font-semibold text-neutral-50' : 'text-neutral-200')}>
                    $100,000 live account<span className="text-xs font-normal text-neutral-400">no prop rules</span>
                  </button>
                </div>
              )
              if (l.kind === 'firm') return searching ? <p key={l.firm} className="px-2 pt-2 pb-0.5 text-xs text-neutral-400">{l.firm}</p> : (
                <div key={l.firm} role="row" className="border-t border-neutral-800">
                  <button type="button" tabIndex={-1} role="gridcell" id={`${id}-${i}-0`} aria-expanded={l.open} data-on={here} onPointerMove={point} onClick={() => toggle(l.firm)} className={row + 'py-1.5 ' + (here ? 'bg-neutral-800 ' : '') + (!live && plan.firm === l.firm ? 'font-semibold text-neutral-50' : 'text-neutral-200')}>
                    <svg width="6" height="10" fill="none" stroke="var(--color-neutral-400)" strokeWidth="1.5" aria-hidden="true" className={l.open ? 'rotate-90' : ''}><path d="m1 1 4 4-4 4" /></svg>
                    <span className="flex-1">{l.firm}</span><span className="text-xs font-normal text-neutral-400">{l.plans.length} {l.plans.length === 1 ? 'account' : 'accounts'}</span>
                  </button>
                </div>
              )
              return (
                <div key={l.firm + l.type} role="row" className={'flex flex-wrap items-center gap-x-3 gap-y-1 rounded py-1 pr-1 pl-2 ' + (searching ? '' : 'ml-4 ') + (here ? 'bg-neutral-800' : '')}>
                  <span role="rowheader" className="min-w-32 flex-1 text-sm text-neutral-300">{l.type}</span>
                  <span className="flex flex-wrap gap-1">
                    {l.plans.map((p, j) => (
                      <button key={p.id} type="button" tabIndex={-1} role="gridcell" id={`${id}-${i}-${j}`} aria-selected={!live && p.id === plan.id} data-on={here && j === col} title={`${terms(p)}, ${price(p)}`}
                        onPointerMove={() => (!here || j !== col) && setOn([i, j])} onClick={() => pick(p)}
                        className={'rounded border px-1.5 py-px text-xs ' + (!live && p.id === plan.id ? 'border-neutral-100 bg-neutral-100 font-semibold text-neutral-950 ' : 'border-neutral-700 text-neutral-200 ') + (here && j === col ? 'outline-2 outline-offset-1 outline-neutral-400' : '')}>
                        {sizeOf(p)}
                      </button>
                    ))}
                  </span>
                </div>
              )
            })}
            {!lines.length && <p className="px-2 py-3 text-sm text-neutral-400">No account like that</p>}
          </div>
          <p aria-live="polite" className="min-h-8 border-t border-neutral-800 px-3 py-1.5 text-xs text-neutral-300">{pointed ? [terms(pointed), price(planFor(pointed, set)), pointed.opts && 'options in the sidebar'].filter(Boolean).join(', ') : ''}</p>
        </div>
      )}
    </div>
  )
}
