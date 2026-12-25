import { useCallback, useEffect, useRef, useState } from 'react'
import { accountQuery, useApp } from '../app'
import { Loading } from '../components/ui'

type Plot = HTMLElement & { _fullData: { y?: ArrayLike<number> }[]; data: { name?: string; type: string; y?: unknown; fill?: string; xaxis?: string }[]; layout: Record<string, unknown> }
type Plotly = { update: (el: Plot, data: object, layout: object, which?: number[]) => Promise<unknown>; restyle: (el: Plot, data: object, which: number[]) => Promise<unknown>; relayout: (el: Plot, layout: object) => Promise<unknown> }

/** jquantstats' own report, on the same daily returns as Performance. Its charts are drawn with Plotly; here they get our greys. */
export default function Report() {
  const { set, theme } = useApp(), src = `/report?${new URLSearchParams(accountQuery(set))}`
  const frame = useRef<HTMLIFrameElement>(null), [shown, setShown] = useState('')
  const dress = useCallback(async () => {
    const w = frame.current?.contentWindow as (Window & { Plotly?: Plotly }) | null | undefined, doc = w?.document
    if (!w || !doc?.body) return
    const root = getComputedStyle(document.documentElement), css = (n: string) => root.getPropertyValue(n).trim(), g = (n: number) => css(`--color-neutral-${n}`)
    doc.documentElement.dataset.theme = document.documentElement.dataset.theme
    group(doc)
    if (!doc.getElementById('font')) doc.head.append(Object.assign(doc.createElement('style'), { id: 'font', textContent: fonts() + STYLE }))
    const clear = (hex: string, a: number) => hex + Math.round(a * 255).toString(16).padStart(2, '0')
    const main = g(100), other = g(500), up = css('--up'), down = css('--down'), P = w.Plotly
    if (P) for (const el of doc.querySelectorAll<Plot>('.js-plotly-plot')) {
      const axes = Object.keys(el.layout).filter((k) => /^[xy]axis\d*$/.test(k)), tall = axes.length > 2 ? 900 : el.data[0]?.type === 'heatmap' ? undefined : 380
      el.parentElement!.style.height = tall ? `${tall}px` : `${Math.max(260, 90 + 30 * ((el.data[0]?.y as unknown[])?.length ?? 5))}px`
      const font = { family: 'Geist Variable, Segoe UI, sans-serif', size: 12, color: g(400) }
      await P.relayout(el, {
        paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)', font, height: tall ?? null, autosize: true, 'title.font': { ...font, size: 15, color: g(50) }, 'title.x': 0, 'title.xref': 'paper', hoverlabel: { bgcolor: g(900), bordercolor: g(700), font: { ...font, color: g(100) } }, 'legend.font': font, 'legend.bgcolor': 'rgba(0,0,0,0)',
        ...Object.fromEntries(axes.flatMap((k) => [[`${k}.gridcolor`, g(800)], [`${k}.showgrid`, k[0] === 'y' && el.data[0]?.type !== 'heatmap'], [`${k}.zerolinecolor`, g(600)], [`${k}.linecolor`, g(700)], [`${k}.tickfont`, font], [`${k}.title.font`, font]])),
        ...Object.fromEntries(axes.filter((k) => (el.layout[k] as { rangeselector?: object }).rangeselector).flatMap((k) => [[`${k}.rangeselector.bgcolor`, g(800)], [`${k}.rangeselector.activecolor`, g(700)], [`${k}.rangeselector.bordercolor`, g(700)], [`${k}.rangeselector.font`, { ...font, color: g(100) }], [`${k}.rangeselector.x`, 1], [`${k}.rangeselector.xanchor`, 'right'], [`${k}.rangeselector.y`, axes.length > 2 ? 1.04 : 1.12]])),
        ...(axes.length > 2 ? {} : { 'legend.x': 0, 'legend.xanchor': 'left' }),
        ...Object.fromEntries(((el.layout.shapes as object[]) ?? []).map((_, i) => [`shapes[${i}].line.color`, g(600)])),
      })
      // The numbers in data are packed, Plotly keeps the readable ones in _fullData.
      for (const [i, t] of el.data.entries()) {
        const own = t.name !== 'NQ', y = el._fullData[i]?.y ?? []
        if (t.type === 'heatmap') await P.restyle(el, { colorscale: [[[0, down], [0.5, g(800)], [1, up]]], xgap: 2, ygap: 2, 'textfont.color': g(50), 'colorbar.outlinewidth': 0, 'colorbar.tickfont.color': g(400), 'colorbar.title.font.color': g(400) }, [i])
        else if (t.type === 'bar') await P.restyle(el, { 'marker.color': own ? [Array.from(y, (v) => (v < 0 ? down : up))] : other, 'marker.line.width': 0, opacity: own ? 0.9 : 0.55 }, [i])
        else if (t.type === 'histogram') await P.restyle(el, { 'marker.color': own ? main : other, opacity: own ? 0.8 : 0.5 }, [i])
        else await P.restyle(el, { 'line.color': t.fill && own ? down : own ? main : other, 'line.width': own ? 1.75 : 1.25, ...(t.fill ? { fillcolor: clear(own ? down : other, own ? 0.25 : 0.12) } : {}) }, [i])
      }
    }
    setShown(src)
  }, [src])
  useEffect(() => { if (shown) void dress() }, [theme]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <p className="px-5 pt-3 text-neutral-300">These figures are per day: profit factor, win rate and the like count days. Trades and Overview count trades, so theirs differ.</p>
      <div className="relative flex min-h-0 flex-1">
        {shown !== src && <div className="absolute inset-0 p-5"><Loading what="the full report" /></div>}
        <iframe ref={frame} title="Full report" onLoad={() => void dress()} className={'min-h-0 w-full flex-1 border-0 transition-opacity ' + (shown === src ? '' : 'opacity-0')} src={src} />
      </div>
    </div>
  )
}

/** The dashboard's own font files, for the page in the frame. */
const fonts = () => [...document.styleSheets].flatMap((s) => [...s.cssRules].flatMap((r) => (r instanceof CSSFontFaceRule && !/Mono/.test(r.style.fontFamily) ? [r.cssText.replace(/url\("?([^")]+)"?\)/g, (_, u: string) => `url("${new URL(u, s.href ?? location.href).href}")`)] : []))).join('\n')

const STYLE = '\nmain .groups{columns:18rem}.drops{display:grid;grid-template-columns:repeat(auto-fit,minmax(20rem,1fr));gap:0 40px}.more>summary{cursor:pointer;color:var(--m);margin-bottom:14px}.more>summary:hover{color:var(--t)}'
/** The figures shown at once. The rest, and any without a value, are under "More figures". */
const MAIN = new Set(['Time in Market', 'Cumulative Return', 'CAGR', 'Sharpe', 'Sortino', 'Max Drawdown', 'Max DD Duration', 'Avg Drawdown', 'Recovery Factor', 'Profit Factor', 'Payoff Ratio', 'MTD', '3M', '6M', 'YTD', '1Y', '3Y (ann.)', '5Y (ann.)', 'All-time (ann.)',
  'Volatility (ann.)', 'Calmar', 'Avg. Return', 'Avg. Win', 'Avg. Loss', 'Win Rate', 'Monthly Win Rate', 'Expected Daily', 'Expected Monthly', 'Expected Yearly', 'Daily VaR', 'Max Consecutive Wins', 'Max Consecutive Losses', 'Best Day', 'Worst Day', 'Beta', 'Alpha', 'Correlation'])
const IN_DAYS = new Set(['Max DD Duration', 'Max Consecutive Wins', 'Max Consecutive Losses'])

/** The long table of figures becomes one small table per subject, side by side. Only the look changes, never a number. */
function group(doc: Document) {
  const table = doc.querySelector<HTMLTableElement>('#metrics table') ?? doc.querySelector<HTMLTableElement>('table.stats-table:has(.table-section-header)')
  if (!table?.tHead) return
  const make = () => Object.assign(doc.createElement('div'), { className: 'groups' }), main = make(), rest = make()
  let title = '', now: Partial<Record<'main' | 'rest', HTMLTableElement>> = {}
  for (const row of [...table.tBodies[0].rows]) {
    if (row.className === 'table-section-header') { title = row.textContent ?? ''; now = {}; continue }
    const name = row.cells[0].textContent?.trim() ?? '', values = [...row.cells].slice(1)
    if (IN_DAYS.has(name)) for (const c of values) { const v = Number(c.textContent); if (c.textContent?.trim() && Number.isFinite(v)) c.textContent = `${v.toLocaleString('en-US')} days` }
    const to = MAIN.has(name) && values[0]?.textContent?.trim() !== 'N/A' ? 'main' : 'rest'
    let t = now[to]
    if (!t) {
      t = now[to] = Object.assign(doc.createElement('table'), { className: 'stats-table' })
      const head = table.tHead.cloneNode(true) as HTMLTableSectionElement
      head.rows[0].cells[0].textContent = title
      t.append(head, doc.createElement('tbody'))
      ;(to === 'main' ? main : rest).append(t)
    }
    t.tBodies[0].append(row)
  }
  const more = Object.assign(doc.createElement('details'), { className: 'more' })
  more.append(Object.assign(doc.createElement('summary'), { textContent: 'More figures' }), rest)
  table.replaceWith(main, more)
  // The worst drops of the strategy and of NQ side by side, their length named in days.
  const lists = [...doc.querySelectorAll<HTMLTableElement>('table.stats-table')].filter((t) => t.tHead?.textContent?.includes('Valley'))
  if (!lists.length) return
  const drops = Object.assign(doc.createElement('div'), { className: 'drops' })
  lists[0].previousElementSibling?.before(drops)
  for (const t of lists) {
    for (const h of t.tHead!.rows[0].cells) if (h.textContent === 'Duration') h.textContent = 'Days'
    const part = doc.createElement('div')
    part.append(...[t.previousElementSibling, t].filter((x): x is Element => !!x && x !== drops))
    drops.append(part)
  }
}
