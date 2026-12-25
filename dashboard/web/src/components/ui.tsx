// The small parts every page is made of.
import { Component, useLayoutEffect, useState, type PropsWithChildren, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AWAY } from '../api'
import type { Async } from '../state'

const SMALL = 'text-sm text-neutral-400'

export function ErrorBox({ title, detail, httpStatus }: { title: string; detail: string; httpStatus?: number }) {
  return (
    <div role="alert" className="rounded-md border border-red-900 bg-red-950 px-4 py-3 text-sm text-red-200">
      <strong className="font-semibold text-red-300">{title}</strong>{!!httpStatus && ` (error ${httpStatus})`}
      <div className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{detail}</div>
    </div>
  )
}
/** A page that breaks says so, and the rest of the dashboard keeps working. */
export class ErrorBoundary extends Component<PropsWithChildren<{ title: string }>, { broken?: Error }> {
  state: { broken?: Error } = {}
  static getDerivedStateFromError = (broken: Error) => ({ broken })
  render() {
    const { broken } = this.state
    return broken ? <ErrorBox title={`${this.props.title}: this could not be drawn`} detail={broken.message} /> : this.props.children
  }
}

export function Panel({ title, subtitle, actions, children }: PropsWithChildren<{ title: string; subtitle?: ReactNode; actions?: ReactNode }>) {
  return (
    <section className="surface rounded-md border border-neutral-800 px-5 pt-4 pb-5">
      <header className="mb-4 flex flex-wrap justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 grow basis-64">
          <h2 className="text-base font-semibold text-neutral-50">{title}</h2>
          {subtitle && <div className={SMALL + ' max-w-[75ch]'}>{subtitle}</div>}
        </div>
        {actions && <div className="self-start">{actions}</div>}
      </header>
      {children}
    </section>
  )
}
/** Moves a page's own switches into the header above it. */
export function HeaderActions({ children }: PropsWithChildren) {
  const [place, find] = useState<Element | null>(null)
  useLayoutEffect(() => find(document.querySelector('#page-actions')), [])
  return place ? createPortal(children, place) : null
}

export type Option<T extends string> = { value: T; label: string; title?: string }
/** One out of a few, side by side. */
export function Segmented<T extends string>({ value, options, onChange, label }: { value: T | null; options: readonly Option<T>[]; onChange: (v: T) => void; label: string }) {
  const look = (on: boolean) => (on ? 'bg-neutral-700 font-medium text-neutral-50' : 'text-neutral-400 hover:text-neutral-50')
  return (
    <div className="inline-flex rounded-md border border-neutral-800 bg-neutral-950 p-0.5" role="group" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={o.value === value} title={o.title} className={`rounded px-2.5 py-0.5 text-sm whitespace-nowrap ${look(o.value === value)}`} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  )
}
/** On or off, with a tick. */
export function Toggle({ pressed, onChange, children, title }: PropsWithChildren<{ pressed: boolean; onChange: (on: boolean) => void; title?: string }>) {
  const ink = pressed ? 'var(--color-neutral-100)' : 'var(--color-neutral-500)'
  return (
    <button type="button" aria-pressed={pressed} title={title} onClick={() => onChange(!pressed)} className={`inline-flex items-center gap-1.5 py-1 text-sm whitespace-nowrap hover:text-neutral-50 ${pressed ? 'text-neutral-100' : 'text-neutral-400'}`}>
      <svg aria-hidden viewBox="0 0 14 14" className="size-3.5">
        <rect x=".5" y=".5" width="13" height="13" rx="3" stroke={ink} fill={pressed ? ink : 'none'} />
        {pressed && <polyline points="3.5,7.2 5.9,9.6 10.5,4.6" stroke="var(--color-neutral-950)" strokeWidth="1.6" fill="none" />}
      </svg>
      {children}
    </button>
  )
}

export const Muted = ({ children }: PropsWithChildren) => <p className={SMALL}>{children}</p>
export const Loading = ({ what }: { what: string }) => <p className={SMALL + ' animate-pulse'} role="status">Working out {what}…</p>
/** One figure, its name above it and a remark below. */
export function Stat({ label, value, sub, title, className }: { label: string; value: string; sub?: string; title?: string; className?: string }) {
  return (
    <div title={title} className="min-w-0 text-xs">
      <div className="text-neutral-400">{label}</div>
      <div className={`text-lg leading-snug font-medium ${className || 'text-neutral-100'}`}>{value}</div>
      {sub && <div className="text-neutral-500">{sub}</div>}
    </div>
  )
}
/** Says that something is coming or went wrong. Nothing once it is there. */
export function AsyncNotice({ state, what, errorTitle }: { state: Async<unknown>; what: string; errorTitle: string }) {
  if (state.status === 'done') return null
  if (state.status === 'error') return <ErrorBox title={state.detail === AWAY ? 'Waiting for the server' : errorTitle} detail={state.detail} httpStatus={state.httpStatus} />
  return state.status === 'loading' ? <Loading what={what} /> : <Muted>Nothing has been worked out yet.</Muted>
}

/** The name of a graph on the left, what its lines mean on the right. */
export function ChartTitle({ children, legend }: PropsWithChildren<{ legend?: ReactNode }>) {
  return (
    <div className="mb-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-neutral-400">
      <h3 className="grow text-sm font-medium text-neutral-200">{children}</h3>
      {legend}
    </div>
  )
}
/** A line or a sign in the colour of the graph, with its meaning. */
export function Key({ color, children, dashed, glyph }: PropsWithChildren<{ color: string; dashed?: boolean; glyph?: string }>) {
  const sample = glyph ? <i className="not-italic" style={{ color }}>{glyph}</i> : <i className="w-4 border-t-2" style={{ borderColor: color, ...(dashed ? { borderTopStyle: 'dashed', borderTopWidth: 1 } : {}) }} />
  return <span className="inline-flex items-center gap-1.5">{sample}{children}</span>
}
