// The firms' rules around big news, followed by a careful trader who cannot know what a release will do. Runs inside the calculation page, before plan-rules.js.
// No entry inside the window. Where the firm wants no position, an open trade is closed at the market price just before it. Where it only limits size, a new trade gets the smaller size.
// NEWS: for each trade near a release [kind, minutes from the release to its entry, to its exit, [price, worst, best until 1 minute before], the same for 2 minutes] (dashboard/news.py).
var newsKey = (t) => [t.d, t.et, t.xt, t.s, t.ep, t.xp].join('|')
function setNews(N) { for (const t of TR) t.news = N[newsKey(t)] }
/** The trade as the rule leaves it: null when it is not taken, the same one when nothing changes. */
function newsTrade(t, rule) {
  if (!t.news || !rule) return t
  const at = t.news.filter(([k]) => rule.kinds.includes(k)), m = rule.min
  if (at.some(([, e]) => e >= -m && e < m)) return rule.cap == null ? null : { ...t, cap: rule.cap }
  // The first release the trade is still open for ends it.
  const x = rule.cap == null && at.filter(([, e, x]) => e < -m && x >= -m).sort((a, b) => b[1] - a[1])[0], c = x && x[2 + m]
  if (!c) return t
  const move = (v) => (v - t.ep) * t.s * t.w, cost = move(t.xp) - t.p + SLIP * TKS * (t.w - t.sp), p = move(c[0]) - cost
  return { ...t, p, al: Math.min(p, Math.max(t.al, move(c[1]) - cost)), mae: t.mae == null ? null : Math.min(p, Math.max(t.mae, move(c[1]) - cost)), mfe: t.mfe == null ? null : Math.max(0, Math.min(t.mfe, move(c[2]))), sp: t.w, xp: c[0], xt: x[0] + ' news', why: 'closed before news', mins: -x[1] - m }
}
var newsKept = new WeakMap
/** The days of points() after the rule. A day without trades left stays in, so all lists line up. */
function newsDays(D, rule, slip) {
  if (!rule) return D
  let by = newsKept.get(D)
  if (!by) newsKept.set(D, by = {})
  return by[JSON.stringify(rule)] ??= D.map(([d, xs]) => [d, xs.flatMap((x) => {
    const t = newsTrade(x.t, rule)
    return !t ? [] : t === x.t ? [x] : [{ ...x, t, p: x.p + t.p - x.t.p - slip * SLIP * (t.sp - x.t.sp), m: x.m + t.al - x.t.al }]
  })])
}
/** What a rule does to the trades of a period. */
function newsCount(per, rule) {
  const r = { all: 0, skipped: 0, closed: 0, smaller: 0 }
  for (const t of TR) if (inPer(t.d, per)) { const v = newsTrade(t, rule); r.all++; if (!v) r.skipped++; else if (v.cap != null) r.smaller++; else if (v !== t) r.closed++ }
  return r
}
// Topstep 50K has its rules in design/funded.js. Around CPI, PPI, jobs and the Fed: no new NQ, and at most 3 MNQ in the evaluation and above $2,000 of profit, 1 MNQ below that.
var TSNEWS = { min: 5, kinds: ['cpi', 'ppi', 'jobs', 'fomc', 'presser'], cap: 3 }
if (PLAN.id == 'ts50') {
  const q0 = qty
  qty = (t, sz, slip, cap) => { const q = q0(t, sz, slip, cap); return cap === Infinity || !t.news || newsTrade(t, TSNEWS) === t ? q : String(sz)[0] == 'N' ? 0 : Math.min(q, cap >= 50 ? 3 : 1) }
}
