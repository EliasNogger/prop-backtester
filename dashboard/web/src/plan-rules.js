// The researched prop plans in the project's own money calculation (design/funded.js, design/smart.js). Runs inside the calculation page, for plans with `rules` (dashboard/plans.py).
// It replaces what is written there for Topstep 50K only: evaluation, funded account, fees, contract limits and the search for good settings.
function applyPlan(P) {
  const R = P.rules, any = Object.values(R)[0], inst = !!P.instant, steps = inst ? [{ target: P.goal, days: 1, cons: null, max: null }] : any.steps
  const of = (s) => R[(s.fee || 's') + (s.path || 's')] || R['s' + (s.path || 's')] || R[(s.fee || 's') + 's'] || any
  const LOW = 1e-6, micro0 = microX, loss0 = lossOf, sized0 = sized, mxf0 = MXF
  PLAN = P; VEST = false
  // While the page opens, some results are worked out with Topstep's rules. They must not be handed out for this plan.
  memo = {}
  // Commission of this firm instead of Topstep's. Only known for NQ and MNQ. The $100,000 account keeps the usual one.
  const nq = CODE == 'NQ' && P.comm, full = nq ? (P.comm[0] - FEE) / PT : 0, small = P.taker ? 0 : nq ? (10 * P.comm[1] - FEE) / PT : mxf0
  // Vest: a fee on the value of the position on both sides instead of a commission, and a size limit by leverage, the lower one for strategies that hold over a weekend.
  feeX = (t) => (P.taker ? (P.taker * (t.ep + t.xp) - FEE / PT) * t.w : 0)
  WKND = P.taker ? TR.filter(overWeekend).length : 0
  microX = (sz, cap) => cap === Infinity ? micro0(sz, cap) : String(sz)[0] == 'N' ? full : small
  lossOf = (t, slip, live) => { MXF = live ? mxf0 : small; const v = loss0(t, slip, live); MXF = small; return !live && P.taker ? v + UP * feeX(t) / t.w : v }
  MXF = small
  // Most contracts. Some plans allow fewer micros than ten for each full contract, or none of one kind.
  // A risk size above the micro limit then trades whole full contracts, if that is more.
  let limit = [0, 0]
  const qty0 = qty
  const most = (t, sz, slip) => {
    const n = limit[0], m = P.lev ? Math.min(limit[1], Math.floor(levCap(t) + 1e-9)) : limit[1]
    if (!isR(sz)) return Math.min(mq(sz), String(sz)[0] == 'N' ? 10 * n : m)
    const q = Math.floor(sz.slice(1) / lossOf(t, slip) + 1e-9)
    return Math.max(MICRO ? Math.min(q, m) : 0, 10 * Math.min(Math.floor(q / 10), n), MICRO && 10 * n <= m ? Math.min(q, 10 * n, m) : 0)
  }
  // Around news a firm may allow a new trade only a few micros and no full contract.
  qty = (t, sz, slip, cap) => {
    if (cap === Infinity) return qty0(t, sz, slip, cap)
    const q = most(t, sz, slip)
    return t.cap == null ? q : String(sz)[0] == 'N' ? 0 : Math.min(q, t.cap)
  }
  const days = (D, sz, n, m, s, ne, news) => { limit = [n, m]; return sized0(newsDays(D, news, s.slip), sz, 0, s, ne) }
  // A soft daily limit closes the day like the own one does; the smaller of the two counts.
  const soft = (s, d) => d && (!d.hard || d.above) ? { ...s, stop: String(Math.min(+s.stop || Infinity, d.amount)) } : s
  daysOf = (s, ne) => (s.cap === Infinity ? sized0(points(s), s.sz, s.cap, s, ne) : days(points(s), s.sz, P.nq, P.mnq, soft(s, any.daily), ne, any.news)).filter((d) => d[1].length)
  /** The loss floor, measured from the start of the account. */
  const floorOf = (r) => {
    let top = 0, fixed = false
    const o = { at: -r.amount, out: 0, up(v) { if (fixed || r.type == 'static') return; top = Math.max(top, v + o.out); o.at = Math.max(o.at, Math.min(r.lock ?? Infinity, top - r.amount)) }, set(v) { o.at = Math.max(o.at, v); fixed = true } }
    return o
  }
  /** Whether the pause before this day closed the account. x: the trading day before it and this one, from sized() in design/funded.js. */
  const idle = (rule, x) => {
    if (!rule || !x) return false
    const [a, b] = x
    if (rule.unit == 'days') return between(a, b) > rule.max
    if (rule.unit == 'months') return (b.slice(0, 4) - a.slice(0, 4)) * 12 + (b.slice(5, 7) - a.slice(5, 7)) > rule.max
    // Counted without walking over the days, because this runs for every day of every account. Monday, 5 January 1970, is day 4.
    const from = Date.parse(a) / 864e5 - 4, to = Date.parse(b) / 864e5 - 4, week = (v) => Math.floor(v / 7), work = (v) => week(v) * 5 + Math.min(5, v - week(v) * 7 + 1)
    return (rule.unit == 'weeks' ? week(to) - week(from) : work(to) - work(from)) > rule.max
  }
  /** One trading day. Returns the new balance, or null when the account is lost. */
  const trade = (b, xs, f, r, daily) => {
    const from = b, hard = !!daily?.hard && !(daily.above && from - daily.amount >= -LOW), bad = (v) => v <= f.at + LOW || hard && v <= from - daily.amount + LOW
    for (const x of xs) {
      if (bad(b + x.m)) return null
      if (r.type == 'intraday') {
        for (const [best, low] of wayOf(x)) { f.up(b + best); if (bad(b + low)) return null }
        f.up(b + (x.hi ?? highOf(x)))
      }
      b += x.p
      if (bad(b)) return null
    }
    return b
  }
  // Stage plans (stage-rules.ts) can set two things on the days. day: the trades of a day, by balance and by what is still needed. own: they mix strategies, so a pause counts from the account's own last day.
  run = (D, i, n = D.length, at = (j) => D[j]) => {
    const path = [0], floor = [-any.loss.amount], goal = [steps[0].target], used = [], rounds = []
    let j = i, d0, d1, late = false, last
    const end = (e) => ({ i, end: e, path, floor, goal, used, late, d0, d1, rounds })
    for (const st of steps) {
      const f = floorOf(any.loss)
      let b = 0, best = 0, days = 0, met = false, done = false, stop = null
      const level = typeof CUT == 'undefined' ? 0 : cutLevel(st.cons, st.target)
      for (; j < n && !done; j++) {
        const [d, all, gap] = at(j), cut = level ? cutDay(all, level) : all, xs = D?.day ? D.day(j, b, Math.max(st.target, st.cons ? best / st.cons : 0) - b, cut) : cut
        d0 ??= d; stop ??= st.max ? addDays(d, st.max) : '9999'
        if (d >= stop || days && idle(any.idle, D?.own ? xs.length && last && [last, d] : gap)) return { ...end('fail'), shut: true }
        d1 = d
        if (xs.length) { days++; last = d }
        if (!met) {
          used.push(...xs)
          const v = trade(b, xs, f, any.loss, any.daily)
          if (v === null) { path.push(f.at); floor.push(f.at); goal.push(goal.at(-1)); return end('fail') }
          best = Math.max(best, v - b); b = v
          if (any.loss.type == 'eod') f.up(b)
        }
        const need = Math.max(st.target, st.cons ? best / st.cons : 0)
        met ||= b >= need - LOW
        late ||= b >= st.target && !met
        path.push(b); floor.push(f.at); goal.push(need)
        if (met && days >= st.days) { done = true; rounds.push(path.length - 1) }
      }
      if (!done) return end('open')
    }
    return end('pass')
  }
  const tiers = (r) => r.scale.map(([v, n, m]) => ({ v: v ?? Infinity, n, m }))
  /** One funded account from day i. L: the days once per contract level. now: an account already on its way, all in dollars from the start balance: b its profit now, floor,
   *  days with a trade, good (days that count) and best day and net (profit) since the last payout, life: best day ever, out: taken out so far before the split, paid: payouts so far,
   *  ago: calendar days since the first trade or the last payout. L.pick: the line for a balance, if not the plan's own contract levels. L.own: as in run. */
  funded = (L, i, s, now) => {
    const r = of(s).funded, T = tiers(r), f = floorOf(r.loss), pays = [], path = [0], floor = [f.at], N = L[0].length
    let { b, days, good, best, net, life, out, paid } = { b: 0, days: 0, good: 0, best: 0, net: 0, life: 0, out: 0, paid: 0, ...now }, since = now?.ago != null ? addDays(L[0][i][0], -now.ago) : null, going = false, on
    const pick = L.pick ?? ((v) => T.findIndex((t) => v < t.v))
    const end = (e, j) => ({ i, e: j, end: e, pays, path, floor })
    if (now) {
      if (r.gross) f.out = out
      if (paid && r.floor != null) f.set(now.floor); else f.at = now.floor
      path[0] = b; floor[0] = f.at
    }
    for (let j = i; j < N; j++) {
      const [d, xs, gap] = L[pick(b)][j]
      if (!xs.length) { path.push(b); floor.push(f.at); continue }
      if (going && idle(r.idle, L.own ? [on, d] : gap)) return end('fail', j - 1)
      since ??= d; days++; going = true; on = d
      const v = trade(b, xs, f, r.loss, r.daily)
      if (v === null) return end('fail', j)
      let day = v - b
      if (r.dayCap) day = Math.min(day, r.dayCap)
      b += day; net += day; best = Math.max(best, day); life = Math.max(life, day)
      if (r.loss.type == 'eod') f.up(b)
      if (day >= (r.dayMin ?? -Infinity)) good++
      const k = paid + pays.length, share = r.cons && r.cons[Math.min(k, r.cons.length - 1)], cap = r.cap ? r.cap[Math.min(k, r.cap.length - 1)] : Infinity
      const whole = r.basis == 'cycle' ? net : r.basis == 'life' ? b + out : net, top = r.basis == 'cycle' ? best : life
      // Where the floor would be after the payout. Plans that let everything be taken out would be lost at once, so half of the loss limit is left in.
      const next = r.floor == null ? f.at : Math.max(f.at, r.floor), room = r.share >= 1 && !r.buffer ? r.loss.amount / 2 : 0
      const amt = Math.min(b * r.share, b - r.buffer, cap, b - next - room, r.fresh ? net / r.fresh : Infinity, r.total ? r.total - out : Infinity)
      if (good >= r.days && net >= Math.max(0.01, k ? r.later : r.first) - LOW && (!share || top <= share * whole + LOW) && between(since, d) >= r.wait && amt >= r.min && (s.when != 'f' || cap === Infinity || amt >= cap)) {
        const cut = r.tiers ? r.tiers.reduce((a, [v, q], z) => { const lo = z ? r.tiers[z - 1][0] : 0; return a + q * Math.max(0, Math.min(b, v ?? Infinity) - Math.max(b - amt, lo)) }, 0) : amt * r.split
        b -= amt; out += amt
        if (r.gross) f.out = out
        if (r.floor != null) f.set(r.floor)
        pays.push({ j, d, days, amt, got: cut - (r.fee || 0) })
        since = d; good = best = net = 0
      }
      path.push(b); floor.push(f.at)
      // Over: all payouts taken, or moved to a live account, whose money is not counted.
      if (r.most && paid + pays.length >= r.most || r.total && out >= r.total - LOW || r.live && day >= r.live - LOW || r.endGross && b + out >= r.endGross - LOW) return end('done', j)
    }
    return end('open', N - 1)
  }
  const price = (s) => { const r = of(s); if (r.price == null) throw new Error('The price of this plan is not known.'); return r }
  /** Whether a failed evaluation is reset instead of bought again, judged on the day itself. It must be cheaper. On a monthly plan a reset does not move the billing date,
   *  so it only buys the rest of the paid month: late in the month a new account costs less. used: part of that month gone. n: resets of this account so far. */
  const resets = (w, used, n) => w.reset != null && w.reset < w.price * (w.monthly ? 1 - used : 1) && (w.resets == null || n < w.resets)
  /** An account closed for its time or a pause cannot be reset, and where resets are counted they are for the first round only. */
  const canReset = (w, a) => a.end == 'fail' && !a.shut && (w.resets == null || !a.rounds.length)
  slot = (X, i, until) => {
    const { D, E, F, s } = X, w = price(s), ev = [], r = { i, ev, evals: 0, passed: 0 }
    // since: the day the running subscription began, k: its next month, n: resets so far. ok: the last evaluation can be reset.
    let since, k = 1, n = 0, ok = false
    while (i < D.length && D[i][0] < until) {
      r.evals++
      if (inst) {
        ev.push([D[i][0], -w.price, 'account'])
        const f = F(i)
        if (f.pays.length) r.passed++
        for (const p of f.pays) if (p.d < until) ev.push([p.d, p.got, 'payout'])
        if (f.end == 'open') break
        i = f.e + 1
        continue
      }
      const a = E[i], d0 = D[i][0], last = i + a.path.length - 2, d1 = D[Math.min(last, D.length - 1)][0]
      const last0 = ok && w.monthly && addMonths(since, k - 1)
      if (ok && resets(w, w.monthly ? between(last0, d0) / between(last0, addMonths(since, k)) : 0, n)) { n++; ev.push([d0, -w.reset, 'reset']) }
      else { since = d0; k = 1; n = 0; ev.push([d0, -w.price, 'evaluation']) }
      if (w.monthly) for (let d; (d = addMonths(since, k)) <= d1 && d < until; k++) ev.push([d, -w.price, 'month'])
      ok = canReset(w, a)
      if (a.end == 'open' || d1 >= until) break
      i = last + 1
      if (a.end != 'pass') continue
      r.passed++
      if (w.fixed) { ev.push([d1, w.fixed, 'payout']); continue }
      if (w.act) ev.push([d1, -w.act, 'activation'])
      if (i >= D.length) break
      const f = F(i)
      for (const p of f.pays) if (p.d < until) ev.push([p.d, p.got, 'payout'])
      if (f.end == 'open') break
      i = f.e + 1
    }
    ev.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)
    let c = 0, low = 0
    r.paid = r.spent = r.payouts = 0
    for (const [, v] of ev) { c += v; low = Math.min(low, c); if (v > 0) { r.paid += v; r.payouts++ } else r.spent -= v }
    r.net = c; r.low = low
    return r
  }
  const evalDays = (D, sz, s, ne, n = P.nq, m = P.mnq) => days(D, sz, n, m, soft(s, any.daily), ne, any.news)
  /** The news rule at a contract level: the size Topstep allows grows with it. */
  const newsAt = (r, i) => Array.isArray(r?.cap) ? { ...r, cap: r.cap[Math.min(i, r.cap.length - 1)] } : r
  const fundDays = (D, sz, s, ne, levels) => { const r = of(s).funded; return r ? (levels ?? tiers(r)).map((t, i) => days(D, sz, t.n, t.m, soft(s, r.daily), ne, newsAt(r.news, t.i ?? i))) : [] }
  const kept = {}
  // A size as the menu knows it: whole full contracts where the plan allows that many, micros otherwise.
  const name = (q) => typeof q != 'number' ? q : q > P.mnq || q >= 10 && q % 10 == 0 && q / 10 <= P.nq ? 'N' + q / 10 : String(q)
  szKey = name
  econ = (s, ne) => {
    const key = JSON.stringify([s.per, s.sz, s.slip, s.stop, s.fz, s.path, s.when, s.fee, !!ne])
    if (kept[key]) return kept[key]
    const known = of(s).price != null
    const D0 = points(s), Q = ne && drawDays(D0), D = Q || D0, line = (v) => Q ? Q.map(([d, k]) => [d, v[k][1], v[k][2]]) : v
    const V = line(evalDays(D0, s.sz, s, ne)), L = fundDays(D0, fsz(s), s, ne).map(line), fm = [], fixed = of(s).fixed
    const E = inst ? [] : D.map((_, i) => run(V, i)), F = (i) => fm[i] ??= funded(L, i, s), X = { D, E, F, s }
    // Accounts from every trading day. A challenge has no funded account: its fixed payout is the end.
    const A = fixed ? D.map((_, i) => i).filter((i) => V[i][1].length).map((i) => { const a = E[i], j = Math.min(i + a.path.length - 2, D.length - 1); return { i, e: j, end: a.end == 'open' ? 'open' : 'done', pays: a.end == 'pass' ? [{ j, d: D[j][0], days: a.path.length - 1, amt: fixed, got: fixed }] : [] } })
      : D.map((_, i) => i).filter((i) => L[0][i][1].length).map(F)
    const end = D.at(-1)[0], Y = !known ? [] : D.map(([d], i) => addDays(d, 365) <= addDays(end, 1) ? slot(X, i, addDays(d, 365)) : null).filter(Boolean), got = A.filter((a) => a.pays.length), at = (k) => A.filter((a) => a.pays.length >= k).length / A.length, net = Y.map((y) => y.net)
    return kept[key] = { A, Y, all: known ? slot(X, 0, '9999') : { net: 0, paid: 0, spent: 0, payouts: 0, evals: 0, passed: 0, low: 0, ev: [] }, first: D[0][0], end, p1: at(1), p2: at(2), p3: at(3), days: qtl(got.map((a) => a.pays[0].days), .5), cal: qtl(got.map((a) => between(D[a.i][0], a.pays[0].d) + 1), .5), avg: A.reduce((t, a) => t + a.pays.reduce((u, p) => u + p.got, 0), 0) / A.length, open: A.filter((a) => a.end == 'open').length / A.length, mid: qtl(net, .5), lo: qtl(net, .1), hi: qtl(net, .9), lost: net.filter((v) => v < 0).length / net.length, none: Y.filter((y) => !y.payouts).length / Y.length }
  }
  /** Every combination, as in design/smart.js, with this plan's fees and rules. */
  search = async (per, slip, tick = () => {}, alive = () => true) => {
    price({})
    const base = { per, slip }, D = points(base), N = D.length, dn = D.map(([d]) => dayNo(d)), starts = dn.flatMap((d, i) => d + 365 <= dn[N - 1] + 1 ? [i] : []), Y = starts.length
    const anniv = any.monthly ? D.map(([d]) => Array.from({ length: 14 }, (_, k) => dayNo(addMonths(d, k)))) : null, out = []
    const keys = Object.keys(R), fees = [...new Set(keys.map((k) => k[0]))], paths = [...new Set(keys.map((k) => k[1]))], whens = any.funded?.cap ? ['a', 'f'] : ['a'], top = Math.max(10 * P.nq, P.mnq)
    const sizes = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 150].filter((q) => q <= top && (MICRO || q % 10 == 0) && (q % 10 == 0 && q / 10 <= P.nq || q <= P.mnq))
    // A challenge or an account funded at once has one size only.
    const single = inst || any.fixed, halves = [any.loss.amount / 2, any.loss.amount / 4].map(r6)
    // Where the firm's daily limit ends the account (FTMO Pro), an own limit below it is always kept, and no size is tried that usually risks more than it: the same limit as startLimit in own-limit.ts.
    const firm = Math.min(...[any.daily, any.funded?.daily].filter((d) => d?.hard && !d.above).map((d) => d.amount)), all = any.loss.amount, step = all >= 1000 ? 250 : all >= 100 ? 50 : all / 2
    const hold = firm < Infinity ? r6(Math.min(all, Math.floor(0.75 * firm / step + LOW) * step)) : 0, stops = hold ? [...new Set([hold, ...halves.filter((v) => v < hold)])].map(String) : ['0', ...halves.map(String)]
    const loss = hold && HASSTOP ? D.flatMap(([, xs]) => xs.map((x) => lossOf(x.t, +slip))).sort((a, b) => a - b) : [], usual = loss.length ? loss[loss.length >> 1] : 0
    const calm = sizes.filter((q, i) => !i || !hold || q * usual <= hold + LOW), risks = hold ? RSZ.filter((z) => +z.slice(1) <= hold) : RSZ, G = { sz: calm, fz: calm, stop: stops }
    Object.assign(GRID, G)
    const kinds = [G, ...(risks.length ? [{ sz: risks, fz: risks }] : [])], total = stops.length * kinds.reduce((a, g) => a + g.fz.length, 0)
    let done = 0, t = Date.now()
    const breathe = async () => { if (Date.now() - t > 40) { tick(done / total); await rest(); t = Date.now() } return alive() }
    for (const stop of stops) for (const kind of kinds) {
      const st = { ...base, stop }, evs = []
      for (const q of kind.sz) {
        if (inst) { evs.push({ q }); continue }
        const V = evalDays(D, name(q), st), end = new Int32Array(N), how = new Uint8Array(N)
        for (let i = 0; i < N; i++) { const a = run(V, i); end[i] = Math.min(N - 1, i + a.path.length - 2); how[i] = a.end == 'pass' ? 1 : a.end == 'fail' ? canReset(any, a) ? 3 : 2 : 0 }
        evs.push({ q, end, how })
        if (!await breathe()) return null
      }
      for (const [z, fz] of kind.fz.entries()) {
        for (const path of paths) {
          const L = fundDays(D, name(fz), { ...st, path })
          for (const when of whens) {
            const F = L.length ? D.map((_, i) => { const f = funded(L, i, { path, when }); return { e: f.e, open: f.end == 'open', d: f.pays.map((p) => dn[p.j]), g: f.pays.map((p) => p.got) } }) : null
            for (const { q, end, how } of single ? [evs[z]] : evs) for (const fee of fees) {
              const w = price({ fee, path }), net = new Float64Array(Y), first = new Float64Array(Y)
              let pays = 0, buys = 0, sum = 0, lost = 0
              for (let y = 0; y < Y; y++) {
                let i = starts[y], f1 = 366, c = 0, since = 0, m = 1, n = 0, can = false
                const s0 = dn[i], until = s0 + 365, take = (f) => { for (let k = 0; k < f.d.length && f.d[k] < until; k++) { c += f.g[k]; pays++; if (f1 == 366) f1 = f.d[k] - s0 + 1 } }
                while (i < N && dn[i] < until) {
                  buys++
                  if (inst) { c -= w.price; take(F[i]); if (F[i].open) break; i = F[i].e + 1; continue }
                  const l = end[i], d1 = dn[l]
                  if (can && resets(w, w.monthly ? (dn[i] - anniv[since][m - 1]) / (anniv[since][m] - anniv[since][m - 1]) : 0, n)) { n++; c -= w.reset }
                  else { since = i; m = 1; n = 0; c -= w.price }
                  if (w.monthly) for (; anniv[since][m] <= d1 && anniv[since][m] < until; m++) c -= w.price
                  can = how[i] == 3
                  if (!how[i] || d1 >= until) break
                  const ok = how[i] == 1
                  i = l + 1
                  if (!ok) continue
                  if (w.fixed) { take({ d: [d1], g: [w.fixed] }); continue }
                  c -= w.act
                  if (i >= N) break
                  const f = F[i]
                  take(f)
                  if (f.open) break
                  i = f.e + 1
                }
                net[y] = c; first[y] = f1; sum += c; lost += c < 0
              }
              const a = net.sort(), v = first.sort(), at = (f) => { const k = (Y - 1) * f, i = Math.floor(k); return a[i] + (a[Math.min(i + 1, Y - 1)] - a[i]) * (k - i) }
              out.push({ sz: q, fz, stop, path, when, fee, avg: sum / Y, mid: at(.5), lo: at(.1), lost: lost / Y, pays: pays / Y, buys: buys / Y, fast: (v[(Y - 1) >> 1] + v[Y >> 1]) / 2 })
            }
          }
        }
        done++
        if (!await breathe()) return null
      }
    }
    // More than one new account a month is not a plan anyone would follow.
    const few = out.filter((o) => o.buys <= 12), r = pickBest(few.length ? few : out)
    return { n: out.length, out, best: r.best.map((o) => ({ ...o, sz: name(o.sz), fz: name(o.fz) })) }
  }
}
