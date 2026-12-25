// The chart in the frame. chart/lite.html (Lightweight Charts) brings its own functions. For chart/tradingview.html, used when you have a TradingView library of your own, the rest of this file adds what that page lacks.
import type { Plan } from './app'
import { arrived } from './view-check'
import { inView, labels, lines, MOST, NAMES, store, WIDEST, type Day, type Level } from './levels'

type Bar = { time: number; high: number; low: number }
type Feed = {
  resolveSymbol: (n: string, ok: (i: Record<string, unknown>) => void, bad: (e: string) => void) => void
  getBars: (s: { ticker: string }, r: string, p: { from: number; to: number; countBack: number }, ok: (b: Bar[], m: object) => void, bad: (e: string) => void) => Promise<void>
}
type Sub = { subscribe: (o: null, f: () => void) => void }
type Shape = { shape?: string; text?: string; overrides?: object }
type TvChart = {
  getVisibleRange: () => { from: number; to: number } | null; resolution: () => string; setResolution: (r: string, done: () => void) => void; onVisibleRangeChanged: () => Sub
  getPanes: () => { getMainSourcePriceScale: () => { getVisiblePriceRange: () => { from: number; to: number } | null; setAutoScale: (on: boolean) => void } | null }[]
  createShape: (p: { time: number; price: number }, o: Shape) => unknown
  createMultipointShape: (p: { time: number; price: number }[], o: Shape & Record<string, unknown>) => unknown
  getShapeById: (id: unknown) => { getPoints: () => { time: number }[] }
  removeEntity: (id: unknown, o: { disableUndo: boolean }) => void
  onDataLoaded: () => Sub; onSymbolChanged: () => Sub
  getTimeScale: () => { width: () => number; barSpacing: () => number; rightOffset: () => number; coordinateToTime: (x: number) => number | null }
  crossHairMoved: () => { subscribe: (o: null, f: (p: { time?: number }) => void) => void }
}
type Nq = { setRun: (t: object[], tf: string, at?: number) => Promise<void>; focusRange: (a: number, b: number) => Promise<void>; theme: () => void; chart: () => TvChart | undefined; ready: () => Promise<void> | undefined }
export type ChartPage = { nq: Nq; /** Other trades in the same place, without moving the view. */ retrade: (trades: object[]) => void; view: (a: number, b: number) => Promise<void>; /** A trade from entry to exit, with room around it. */ focus: (a: number, b: number) => Promise<void>; watch: () => void; levels: (on: boolean) => void; axis: (on: (a: Axis) => void) => () => void }
/** Where the candles are across the frame: the plot's left edge, its width and what is left of the frame, in pixels; the time of the candle at every pixel; the crosshair's candle. */
export type Axis = { left: number; width: number; right: number; times: (number | null)[]; cross: number | null }

const NY = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }), offsets = new Map<number, number>()
/** Minutes after midnight in New York. The clock only changes on Sundays, so one look per day is enough. */
function minute(ms: number) {
  const d = Math.floor(ms / 864e5)
  if (!offsets.has(d)) offsets.set(d, Number(NY.format(d * 864e5 + 432e5)) - 12)
  return (((ms / 6e4 + offsets.get(d)! * 60) % 1440) + 1440) % 1440
}

/** An hour of the New York clock on a date, in seconds. */
export const nyTime = (d: string, hour: number) => Date.parse(d) / 1e3 + (hour - (minute(Date.parse(d) + 432e5) / 60 - 12)) * 3600

const SHORT: [RegExp, string][] = [[/^(Long|Short) /, ''], [/, trailing stop/, ' trail'], [/, target/, ' tgt'], [/, time exit/, ' time'], [/, exit signal/, ' signal'], [/, stop\b(?! data)/, ' stop'], [/, no stop data/, ', no stop'], [/, estimated prices/, ', est.']]
/** A trade's label with a real minus sign. short: without the side, which the box shows, and with the exit reason in one word. */
const tidy = (text: string, short: boolean) => (short ? SHORT.reduce((t, [from, to]) => t.replace(from, to), text) : text).replace('-$', '−$')
/** More than three full labels would start within the width of one. */
function crowded(starts: number[], times: number[], bars: number) {
  const at = starts.map((t) => { let lo = 0, hi = times.length; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] < t) lo = m + 1; else hi = m } return lo }).sort((a, b) => a - b)
  return at.some((v, i) => i >= 3 && v - at[i - 3] < bars)
}

/** The candles' own area in the frame. The library draws them in a frame of its own. */
function pane(win: Window) {
  const inner = win.document.querySelector<HTMLIFrameElement>('#tv iframe'), canvas = inner?.contentDocument?.querySelector('.chart-markup-table.pane canvas')
  if (!inner || !canvas) return null
  const a = inner.getBoundingClientRect(), b = canvas.getBoundingClientRect()
  return { left: a.left + b.left, top: a.top + b.top, width: b.width, height: b.height }
}

/** A level of the day in view that is above or below the prices shown: its name and price at that edge, so the autoscale stays as it is. */
function edgeLabels(win: Window, price: () => { from: number; to: number } | null) {
  const row = () => { const e = win.document.body.appendChild(win.document.createElement('div')); e.style.cssText = 'position:absolute;display:none;gap:14px;font:11px/16px system-ui,sans-serif;pointer-events:none;white-space:nowrap;padding:0 4px;z-index:1'; return e }
  const top = row(), bottom = row()
  let levels: Level[] = [], sig = ''
  const draw = () => {
    const r = levels.length ? price() : null, at = r ? pane(win) : null
    const text = (above: boolean) => (!r || !at ? [] : [...new Set(levels.map((l) => l.kind))].flatMap((kind) => {
      const all = levels.filter((l) => l.kind === kind).flatMap((l) => l.points.map((p) => p.price))
      if (!all.every((v) => (above ? v > r.to : v < r.from))) return []
      return [`${above ? '↑' : '↓'} ${NAMES[kind]} ${all[all.length - 1].toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`]
    }))
    const up = text(true), down = text(false), css = getComputedStyle(document.documentElement), next = JSON.stringify([up, down, at, css.getPropertyValue('--bg-surface')])
    if (next === sig) return
    sig = next
    for (const [e, list] of [[top, up], [bottom, down]] as const) {
      e.style.display = at && list.length ? 'flex' : 'none'
      if (!at || !list.length) continue
      e.replaceChildren(...list.map((t) => Object.assign(win.document.createElement('span'), { textContent: t })))
      // At the left, under the open-high-low-close line: the names of the lines are at the right. The library's mark is bottom left.
      Object.assign(e.style, { left: `${at.left + (e === top ? 6 : 48)}px`, top: `${e === top ? at.top + 24 : at.top + at.height - 20}px`, color: css.getPropertyValue('--text-muted'), background: css.getPropertyValue('--bg-surface') })
    }
  }
  // The price scale can be dragged without the library saying so.
  win.setInterval(draw, 250)
  return (l: Level[]) => { levels = l; draw() }
}

const getLevels = store((a, z) => fetch(`/api/levels?a=${a}&z=${z}`).then((r) => (r.ok ? (r.json() as Promise<Day[]>) : Promise.reject(r.status))))
const QUIET = { lock: true, disableSelection: true, disableSave: true, disableUndo: true, showInObjectsTree: false, zOrder: 'bottom' }

/** Yesterday's high and low, the night's and VWAP, under the trades. Their own drawings: the chart page's reset() knows nothing of them. */
function levelLines(win: Window, candles: Map<string, Map<number, unknown>>, chart: () => TvChart | undefined, symbol: () => string, tooWide: (v: boolean) => void) {
  const had = new Map<string, { sig: string; ids: unknown[] }>()
  let on = false, key = '', timer = 0, busy = false, again = false, tries = 0
  const edges = edgeLabels(win, () => { try { return chart()!.getPanes()[0].getMainSourcePriceScale()?.getVisiblePriceRange() ?? null } catch { return null } })
  const drop = (ids: unknown[]) => ids.forEach((i) => { try { chart()!.removeEntity(i, { disableUndo: true }) } catch { /* gone with the chart */ } })
  const clear = () => { for (const x of had.values()) drop(x.ids); had.clear(); edges([]) }
  const later = () => { clearTimeout(timer); timer = window.setTimeout(() => void draw(), 200) }
  // What the drawing depends on. An answer that arrives after it changed is not used.
  const now = () => { const c = chart()!; return `${on}|${symbol()}|${c.resolution()}` }
  async function draw() {
    const c = chart()
    if (!c || !win.frameElement) return
    if (busy) { again = true; return }
    busy = true
    try {
      const v = c.getVisibleRange(), res = c.resolution(), k = now(), wide = /D/.test(res) || Number(res) > 30 || (!!v && v.to - v.from > WIDEST)
      if (k !== key) { clear(); key = k; tries = 0 }
      tooWide(wide)
      if (!on || !v || wide) return clear()
      const days = await getLevels(v.from, v.to), r = c.getPanes()[0].getMainSourcePriceScale()?.getVisiblePriceRange(), at = c.getVisibleRange()
      if (now() !== k || !at || at.from !== v.from || at.to !== v.to) { again = true; return }
      if (!r || !days.length) return clear()
      const times = [...(candles.get(res)?.keys() ?? [])].filter((t) => t >= days[0].start && t < days[days.length - 1].start + 86400).sort((a, b) => a - b)
      const view = inView(days, times, v.from, v.to)
      if (view.length > MOST) { tooWide(true); return clear() }
      const gap = (14 * (r.to - r.from)) / Math.max(120, win.innerHeight - 75)
      // Day zoom: the day with the most candles in view is the one that is looked at.
      const shown = (d: Day) => times.filter((t) => t >= Math.max(v.from, d.start) && t <= Math.min(v.to, d.start + 86400 - 1)).length
      edges(v.to - v.from <= 1.5 * 86400 && view.length ? lines(view.reduce((a, d) => (shown(d) > shown(a) ? d : a)), times) : [])
      for (const [d, x] of had) if (!view.some((q) => q.d === d)) { drop(x.ids); had.delete(d) }
      for (const [i, day] of view.entries()) {
        // The labels stay at the right edge when a line goes on past it.
        const edge = times.filter((t) => t <= v.to).at(-1) ?? 0, all = lines(day, times), text = view.length <= 3 || (view.length <= 6 && i === view.length - 1) ? labels(all, gap, edge) : []
        const sig = JSON.stringify([all.map((l) => [l.kind, l.points.length, l.points[0].time, l.points[l.points.length - 1].time]), text])
        if (had.get(day.d)?.sig === sig) continue
        drop(had.get(day.d)?.ids ?? [])
        had.delete(day.d)
        const ids = await shapes(c, all, text, times)
        // A drawing made before its candles arrived sits at the wrong time: take it off and try again.
        let ok = true
        try { ok = !ids.length || c.getShapeById(ids[0]).getPoints()[0].time === all[0].points[0].time } catch { /* not readable: kept */ }
        if (now() !== k || !ok) { drop(ids); if (++tries < 20) again = true; return }
        had.set(day.d, { sig, ids })
      }
    } finally {
      busy = false
      if (again) { again = false; later() }
    }
  }
  async function shapes(c: TvChart, all: Level[], text: ReturnType<typeof labels>, times: number[]) {
    const css = getComputedStyle(document.documentElement), bright = css.getPropertyValue('--text-secondary').trim(), soft = css.getPropertyValue('--text-muted').trim()
    const add = async (p: { time: number; price: number }[], o: Record<string, unknown>) => { try { return await c.createMultipointShape(p, { ...QUIET, ...o }) } catch { return null } }
    const made = all.map((l) => l.kind === 'vwap'
      ? add(l.points, { shape: 'path', overrides: { lineColor: bright, lineWidth: 1, lineStyle: 0, leftEnd: 0, rightEnd: 0 } })
      // Yesterday dashed, the night dotted.
      : add(l.points, { shape: 'trend_line', overrides: { linecolor: l.kind[0] === 'p' ? bright : soft, linewidth: 1, linestyle: l.kind[0] === 'p' ? 2 : 1, showLabel: false } }))
    for (const t of text) {
      const from = times.filter((x) => x < t.time).at(-4) ?? times.find((x) => x < t.time)
      if (from !== undefined) made.push(add([{ time: from, price: t.price }, { time: t.time, price: t.price }], { shape: 'trend_line', text: t.text, zOrder: 'top',
        overrides: { linecolor: 'rgba(0,0,0,0)', showLabel: true, textcolor: soft, fontsize: 11, bold: false, horzLabelsAlign: 'right', vertLabelsAlign: 'bottom' } }))
    }
    return (await Promise.all(made)).filter((id) => id !== null)
  }
  return { later, set: (v: boolean) => { if (v !== on) { on = v; later() } } }
}

export function onTheChart(win: Window, ny: boolean, seen: (a: number, b: number) => void, tooWide: (v: boolean) => void): ChartPage {
  const lite = (win as Window & { lite?: (ny: boolean, seen: (a: number, b: number) => void, tooWide: (v: boolean) => void, tools: object) => ChartPage }).lite
  if (lite) return lite(ny, seen, tooWide, { get: getLevels, inView, lines, labels, MOST, WIDEST })
  const w = win as Window & { nq: Nq; eval: (code: string) => unknown }, nq = w.nq, feed = w.eval('feed') as Feed
  const candles = new Map<string, Map<number, [number, number]>>()
  const levels = levelLines(win, candles, () => nq.chart(), () => w.eval('sym') as string, tooWide)
  const resolve = feed.resolveSymbol.bind(feed), bars = feed.getBars.bind(feed)
  if (ny) feed.resolveSymbol = (n, ok, bad) => resolve(n, (i) => ok({ ...i, session: '0930-1600', intraday_multipliers: ['1', '5', '15', '30'] }), bad)
  feed.getBars = (s, r, p, ok, bad) => {
    const cut = ny && !/D/.test(r)
    // A New York day has 6.5 of the 23 hours, so four times as many candles are asked for.
    return bars(s, r, cut ? { ...p, countBack: p.countBack * 4 } : p, (all, m) => {
      const b = cut ? all.filter((x) => { const t = minute(x.time); return t >= 570 && t < 960 }) : all, k = candles.get(r) ?? new Map<number, [number, number]>()
      for (const x of b) k.set(x.time / 1e3, [x.high, x.low])
      candles.set(r, k)
      // The library builds 1 and 4 hour candles from these smaller ones itself. The chart page only draws trades where it knows of candles, so it is told.
      const known = w.eval('first') as Record<string, number>
      if (b.length) for (const big of r === '60' ? ['240'] : ny && r === '30' ? ['60', '240'] : []) known[s.ticker + big] = Math.min(known[s.ticker + big] ?? Infinity, b[0].time / 1e3)
      ok(b, m)
      levels.later()
    }, bad)
  }

  // Labels: clear of every candle and label they would cover, above or below, whichever is nearer. Where trades crowd, the labels are shortened.
  let turn = 0
  let placed: { a: number; z: number; low: number; top: number }[] = [], hidden: number[] = [], short: boolean | null = null, gen: unknown = null, scale = 0, timer = 0, sized = 0, watching = false
  const price = () => { try { return nq.chart()!.getPanes()[0].getMainSourcePriceScale()?.getVisiblePriceRange() ?? null } catch { return null } }
  const watch = () => {
    if (watching) return
    watching = true
    void nq.ready()?.then(() => {
      const c = nq.chart()!, make = c.createShape.bind(c), candleFrame = win.document.querySelector<HTMLIFrameElement>('#tv iframe')?.contentDocument
      for (const type of ['mousedown', 'wheel', 'touchstart']) candleFrame?.addEventListener(type, () => { turn++ }, { capture: true, passive: true })
      // One line of open, high, low, close instead of three lines over the candles and room for labels above them.
      w.eval(`(()=>{const set=W.applyOverrides.bind(W),own={'paneProperties.topMargin':24,'paneProperties.legendProperties.showSeriesTitle':false,'paneProperties.legendProperties.showStudyTitles':false,'paneProperties.legendProperties.showStudyValues':false};W.applyOverrides=o=>set({...o,...own});set(own)})()`)
      // Grey volume. The study can arrive after the chart is ready and takes its own colours when it loads, so it is told until that has settled, and again after new data.
      const grey = w.eval(`()=>{let n=0;for(const x of CH.getAllStudies())if(x.name=='Volume'){const s=CH.getStudyById(x.id);s.applyOverrides({'volume.color.0':'rgba(140,140,140,0.3)','volume.color.1':'rgba(140,140,140,0.3)'});if(!s.isLoading())n++}return n}`) as () => number
      let waits = 0, sure = 0
      const volume = () => { let ok = 0; try { ok = grey() } catch { /* not there yet */ } if (ok ? ++sure < 6 : ++waits < 100) win.setTimeout(volume, ok ? 500 : 150) }
      const again = () => { if (sure >= 6) { sure = 3; volume() } }
      volume()
      c.onDataLoaded().subscribe(null, again)
      c.onSymbolChanged().subscribe(null, again)
      c.createShape = (p, o) => {
        const v = c.getVisibleRange(), r = price(), k = candles.get(c.resolution())
        if (o.shape !== 'text' || !v || !r || !k) return make(p, o)
        if (gen !== w.eval('gen')) { gen = w.eval('gen'); placed = []; hidden = []; short = null }
        const px = (r.to - r.from) / Math.max(120, win.innerHeight - 75), times = [...k.keys()].filter((t) => t >= v.from && t <= v.to).sort((a, b) => a - b)
        if (times.length < 5) return make(p, o)
        scale = (r.to - r.from) * (v.to - v.from)
        const perBar = Math.max(1, win.innerWidth - 130) / times.length, wide = (text: string) => Math.ceil((text.length * 6.9 + 14) / perBar)
        const trades = w.eval('T') as { a: number; z: number }[]
        short ??= crowded(trades.map((t) => t.a).filter((t) => t >= v.from && t <= v.to), times, wide(tidy(o.text ?? '', false)))
        const text = tidy(o.text ?? '', short), bars_ = wide(text), put = (time: number, at: number) => make({ time, price: at }, { ...o, text })
        // A trade that began before the left edge gets its label at the edge.
        const long = trades.some((t) => t.a < v.from && t.z > v.from && Math.abs(t.a - p.time) < 7200), i = long ? 0 : Math.max(0, times.findIndex((t) => t >= p.time)), off = !long && (p.time < v.from || p.time > v.to)
        // Not on screen: no label yet, otherwise its end would stick into the picture.
        if (off) { hidden.push(p.time); return make(p, { ...o, text: ' ', overrides: { fillBackground: false } }) }
        // Near the right edge the label moves left until it fits.
        const a = Math.max(0, Math.min(i, times.length - bars_)), z = a + bars_, row = 19 * px, under = times.slice(a, z).map((t) => k.get(t)!)
        const taken = (top: number) => placed.find((q) => q.a < z && q.z > a && top - row < q.top && top > q.low)
        let up = Math.max(p.price, ...under.map(([high]) => high + 23 * px)), down = Math.min(...under.map(([, low]) => low - 6 * px))
        for (let q = taken(up); q; q = taken(up)) up = q.top + row
        for (let q = taken(down); q; q = taken(down)) down = q.low - px
        const fitsUp = up <= r.to - 40 * px, fitsDown = down - row >= r.from + 30 * px
        let top = fitsDown && (!fitsUp || p.price - down < up - p.price) ? down : up
        // No room on either side: just inside the picture, below the labels already there.
        if (!fitsUp && !fitsDown) {
          top = r.to - 40 * px
          for (const q of [...placed].sort((x, y) => y.top - x.top)) if (q.a < z && q.z > a && top - row < q.top && top > q.low) top = q.low
        }
        placed.push({ a, z, low: top - row, top })
        return put(long || a !== i ? times[a] : p.time, top)
      }
      // A higher or lower chart changes how much room a label has.
      win.addEventListener('resize', () => { if (placed.length) { clearTimeout(sized); sized = window.setTimeout(() => w.eval('reset(),later()'), 250) } })
      c.onDataLoaded().subscribe(null, levels.later)
      win.addEventListener('resize', levels.later)
      levels.later()
      c.onVisibleRangeChanged().subscribe(null, () => {
        levels.later()
        clearTimeout(timer)
        timer = window.setTimeout(() => {
          const v = c.getVisibleRange(), r = price()
          if (!v) return
          seen(v.from * 1e3, v.to * 1e3)
          // Far enough in or out that the labels no longer fit, or a trade without one came into view: they are placed again.
          const f = r && placed.length ? ((r.to - r.from) * (v.to - v.from)) / scale : 1
          if (f > 1.3 || f < 0.7 || hidden.some((t) => t >= v.from && t <= v.to)) { hidden = []; w.eval('reset(),later()') }
        }, 120)
      })
    })
  }
  // The library says a new candle size is set before its candles have arrived. A range asked for then is clamped to the end of the
  // ones already there (and the chart page may then move on to the next year), so it is asked for again until the candles show it.
  // Small candles far back take a while to load, hence up to half a minute. A newer request, or the mouse on the candles, ends it.
  // One request at a time: an older one that is still loading would otherwise finish last and take the view with it.
  let queue: Promise<unknown> = Promise.resolve()
  let asked: { mine: number; again: () => void } | null = null
  const settle = async (a: number, b: number, run: () => Promise<void>) => {
    const mine = ++turn, stop = Date.now() + 30_000
    asked = { mine, again: () => void settle(a, b, run) }
    // A far date can take longer than the wait below. When such an older request ends, it moves the candles, so the newest is asked once more.
    const late = () => { if (mine !== turn && asked?.mine === turn) asked.again() }
    for (let i = 1; mine === turn && Date.now() < stop; i++) {
      await (queue = queue.then(() => mine === turn && Promise.race([run().catch(() => {}).then(late), new Promise((ok) => win.setTimeout(ok, 8000))])))
      await new Promise((ok) => win.setTimeout(ok, Math.min(150 * i, 1500)))
      if (arrived(nq.chart()?.getVisibleRange() ?? null, a / 1e3, b / 1e3)) return
    }
  }
  // The market of all years has to load every small candle between today and an old date, which can fail. So an old date is first
  // moved to the market of its own year, as the chart page does for a picked trade when it is not there yet.
  const year = w.eval(`async(t)=>{if(!CH)return;const s=upTo(t);if(s!='NQ'&&sym!=s){await setSym(s);reset()}}`) as (t: number) => Promise<void>
  const near = async (a: number, b: number) => { await year(a / 1e3); await nq.focusRange(a, b) }
  const view = (a: number, b: number) => {
    const wide = (b - a) / 864e5
    if (wide <= 100) return settle(a, b, () => near(a + (b - a) / 3, b - (b - a) / 3)) // it shows three times what it is asked for
    const go = w.eval(`async(from,to,res)=>{if(!CH)return;const s=res=='1D'?'NQ':upTo(from);if(sym!=s){await setSym(s);reset()}if(CH.resolution()!=res)await new Promise(k=>CH.setResolution(res,k));CH.getPanes()[0].getMainSourcePriceScale()?.setAutoScale(true);await range(from,to)}`) as (a: number, b: number, r: string) => Promise<void>
    return settle(a, b, () => go(a / 1e3, b / 1e3, wide <= 400 ? '240' : '1D'))
  }
  const focus = (a: number, b: number) => {
    const pad = Math.max(b - a, 54e5)
    return settle(a - pad, b + pad, () => near(a, b))
  }
  // Where the candles are, looked at before every frame and passed on only when it changed.
  const axis = (on: (a: Axis) => void) => {
    let frame = 0, sig = '', cross: number | null = null, listening = false, last: Axis | null = null
    const tick = () => {
      frame = requestAnimationFrame(tick)
      try {
        const c = nq.chart(), at = c && pane(win)
        if (!c || !at || !win.innerWidth) return
        if (!listening) {
          c.crossHairMoved().subscribe(null, (p) => { cross = p.time ?? null })
          win.document.querySelector('#tv iframe')!.addEventListener('mouseleave', () => { cross = null })
          listening = true
        }
        const t = c.getTimeScale(), width = Math.round(Math.min(at.width, t.width())), seen = [0, width >> 2, width >> 1, width - 1].map((x) => t.coordinateToTime(x))
        const next = JSON.stringify([at.left, width, win.innerWidth, t.barSpacing(), t.rightOffset(), seen])
        if (next === sig && last) { if (last.cross !== cross) on((last = { ...last, cross })); return }
        if (seen[3] === null) return
        sig = next
        on((last = { left: at.left, width, right: win.innerWidth - at.left - width, times: Array.from({ length: width }, (_, x) => t.coordinateToTime(x)), cross }))
      } catch { /* the chart is being set up or taken down */ }
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }
  // setRun would also move the view. So the chart page's list is filled the way setRun fills it, and drawn again.
  const fill = w.eval(`(list)=>{T=list.map((t,i)=>({n:i+1,a:Date.parse(t.entry_ts)/1e3,z:Date.parse(t.exit_ts)/1e3,ep:t.entry_price,xp:t.exit_price,s:t.direction=='long'?1:-1,why:t.exit_reason,pnl:t.pnl,stops:t.stops,tp:t.target,cx:t.cx||0,est:t.est})).sort((a,b)=>a.a-b.a);reset();later()}`) as (list: object[]) => void
  return { nq, retrade: fill, view, focus, watch, levels: levels.set, axis }
}

/** The profit line of a graph of evaluations. With several rounds each starts again at zero, so it is one round's target. */
export const roundGoal = (plan: Plan) => ((plan.rounds ?? 1) > 1 ? plan.rules!.ss.steps[0].target : plan.goal)
