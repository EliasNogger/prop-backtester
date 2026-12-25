// Shared by the random-entries and S&P pages: the table of every strategy.
import type { ReactNode } from 'react'
import { CELL, HEAD, LINK, TABLE } from './all-parts'
import { useApp } from './app'
import { AsyncNotice, Panel } from './components/ui'
import { progress, type Summary } from './extra'

export type Column<R> = { name: string; cell: (r: R) => ReactNode; title?: string; right?: boolean }
export function Every<R extends { id: string }>({ got, error, columns, note }: { got: Summary<R> | null; error: string; columns: Column<R>[]; note: string }) {
  const { catalog, set, change } = useApp()
  if (!got) return <AsyncNotice state={error ? { status: 'error', detail: error, httpStatus: 0 } : { status: 'loading' }} what="the list" errorTitle="The list could not be loaded" />
  const rows = new Map(got.rows.map((r) => [r.id, r])), line = progress(got)
  return (
    <Panel title="Every strategy" subtitle={line || undefined}>
      <table className={TABLE + ' table-fixed'} aria-label="Every strategy">
        <colgroup><col className="w-[28%]" />{columns.map((c) => <col key={c.name} />)}</colgroup>
        <thead><tr>
          <th scope="col" className={HEAD + 'text-left'}>Strategy</th>
          {columns.map((c) => <th key={c.name} scope="col" title={c.title} className={HEAD + (c.right ? 'text-right' : 'text-left')}>{c.name}</th>)}
        </tr></thead>
        <tbody>
          {catalog.strategies.map((s) => {
            const r = rows.get(s.id), on = s.id === set.s
            return (
              <tr key={s.id} aria-current={on || undefined} className={on ? 'bg-neutral-800' : 'hover:bg-neutral-800/50'}>
                <td className={CELL + 'break-words ' + (on ? 'font-semibold' : '')}><button type="button" className={'text-left ' + LINK} onClick={() => change({ s: s.id })}>{s.name}</button></td>
                {r ? columns.map((c) => <td key={c.name} className={CELL + (c.right ? 'text-right' : '')}>{c.cell(r)}</td>) : <td colSpan={columns.length} className={CELL + 'text-neutral-500'}>waiting</td>}
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="mt-3 max-w-[110ch] text-sm text-neutral-400">{note}</p>
    </Panel>
  )
}
