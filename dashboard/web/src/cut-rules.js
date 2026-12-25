// "Cut winners", for evaluations with a consistency rule: once a day has made the rule's share of the round's target, the open trade is closed there with a limit order and no more trades are taken that day.
// Runs inside the calculation page, after news-rules.js and before plan-rules.js. As in stageDay (design/stages.js), the worst open loss of a trade is taken to come before its best open profit.
var CUT = false
/** The log needs the best open profit of every trade. */
function setCut(on) { CUT = on && HASMFE }
/** The most one day may make in a round with this share and target. 0: no cut. */
var cutLevel = (share, target) => (CUT && share ? Math.round(share * target * 100) / 100 : 0)
/** A sized trade's best open profit after its own costs, in dollars, one tick less: a limit order there is only sure to fill when price goes past it. null: a daily limit had closed it before. */
var bestOpen = (x) => (x.dll ? null : x.p + Math.max(0, x.t.mfe - TICK * x.t.w - costOf(x.t) - x.t.p) * x.q * UP)
/** The trade's own worst open result. With several trades open at once, m is what the whole account was down, which can be less; a winner may only be cut if its own worst, taken to come first, did not end the account. */
var ownLow = (x) => (x.t.mae == null || x.t.al == null ? x.m : Math.min(x.m, x.m + (x.t.mae - x.t.al) * x.q * UP))
var cutKept = new WeakMap
/** One day's trades with the day stopped at the level. */
function cutDay(xs, level) {
  const old = cutKept.get(xs)
  if (old && old.level === level) return old.out
  let made = 0, out = xs
  for (let k = 0; k < xs.length; k++) {
    const x = xs[k], best = bestOpen(x)
    if (best !== null && made + best >= level - TIE) { out = [...xs.slice(0, k), { ...x, p: level - made, m: ownLow(x), cut: 1, way: null }]; break }
    made += x.p
  }
  cutKept.set(xs, { level, out })
  return out
}
// The old evaluation (run in design/app.js, and flat for the quick random ones in design/monte.js). plan-rules.js replaces run for the other plans.
var cutRun = run
run = (D, i, n = D.length, at = (j) => D[j]) => {
  const share = PLAN.cons, level = cutLevel(share, PLAN.goal)
  if (!level) return cutRun(D, i, n, at)
  // No day can break the rule now, so the target never rises. This also keeps rounding noise from raising it.
  PLAN.cons = 0
  try { return cutRun(D, i, n, (j) => { const [d, xs, gap] = at(j); return [d, cutDay(xs, level), gap] }) } finally { PLAN.cons = share }
}
if (typeof flat == 'function') {
  var cutFlat = flat
  flat = (D) => { const level = cutLevel(PLAN.cons, PLAN.goal); return cutFlat(level ? D.map(([d, xs]) => [d, cutDay(xs, level)]) : D) }
}
/** Smart settings: the searches without and with the cut, picked from as one list (pickBest in design/smart.js). The mark on the fee keeps a setting's neighbours to the same choice.
 *  A pick only cuts when that is over 2% better at its goal than the best setting that does not. */
function pickCut(plain, cut) {
  const all = plain.concat(cut.map((o) => ({ ...o, fee: o.fee + '+', cut: true }))), few = PLAN.rules ? all.filter((o) => o.buys <= 12) : []
  const list = few.length ? few : all, without = list.filter((o) => !o.cut)
  // What each goal is after, higher is better, in the order of GOALS: money, payouts, speed, losing years, all-rounder.
  const after = [(o) => o.score.money, (o) => o.score.pays, (o) => o.score.fast, (o) => o.score.safe, (o) => o.score.all]
  const best = pickBest(list).best.map((o, i) => {
    if (!o.cut || !without.length) return o
    const u = without.reduce((a, b) => (after[i](b) > after[i](a) ? b : a))
    return after[i](o) - after[i](u) > 0.02 * Math.abs(after[i](u)) ? o : u
  })
  return { n: plain.length + cut.length, best: best.map((o) => ({ ...o, fee: o.fee[0], cut: o.cut ? '1' : '0' })) }
}
