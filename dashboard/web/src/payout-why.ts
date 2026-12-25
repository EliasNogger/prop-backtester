// Where the money of an average 12 months comes from, how its accounts ended, and one sentence on the main reason.
import { pc } from './app'

export type Why = {
  /** 12-month stretches. All other numbers are averages over them, except mid (the median stretch). */
  n: number; net: number; mid: number; months: number
  money: { payout: number; evaluation: number; /** Failed evaluations reset for less than a new one. */ reset: number; month: number; activation: number; account: number }
  ev: { pass: number; lost: number; idle: number; late: number; open: number }
  fund: { paid: number; lost: number; idle: number; open: number }
  inst: boolean; fixed: boolean; idles: boolean; limit: boolean
}

/** Runs in the calculation page, with `s` the settings. It walks every stretch the way slot() in design/funded.js and plan-rules.js does.
 *  An account that failed with its balance above the floor was not lost: the time limit passed, or it stood still too long. */
export const WHY = `(()=>{const e=econ(s),D=points(s),at=new Map(D.map(([d],i)=>[d,i])),T=new Map(daysOf(s).map(x=>[x[0],x])),V=D.map(([d])=>T.get(d)??[d,[],null]),
R=PLAN.rules?Object.values(PLAN.rules):[],st=R[0]?.steps??[],inst=!!(PLAN.instant||PLAN.inst),fixed=!!R[0]?.fixed,seen=[],next=[],
money={payout:0,evaluation:0,reset:0,month:0,activation:0,account:0},ev={pass:0,lost:0,idle:0,late:0,open:0},fund={paid:0,lost:0,idle:0,open:0};
for(let k=e.A.length-1,i=D.length-1;i>=0;i--){while(k>=0&&e.A[k].i>=i)k--;next[i]=e.A[k+1]}
const account=(i,until)=>{const a=next[i];if(!a)fund.open++;else if(a.pays.some(p=>p.d<until))fund.paid++;else if(a.end!='fail'||D[a.e][0]>=until)fund.open++;else if(a.e-a.i<a.path.length-1)fund.idle++;else fund.lost++};
for(const y of e.Y){const until=addDays(D[y.i][0],365);for(const[d,v,kind]of y.ev){money[kind]+=v;const i=at.get(d);
if(kind=='account')account(i,until);
if(kind!='evaluation'&&kind!='reset')continue;const a=seen[i]??=run(V,i),last=i+a.path.length-2;
if(a.end=='open'||D[Math.min(last,D.length-1)][0]>=until)ev.open++;
else if(a.end=='pass'){ev.pass++;if(!fixed&&last+1<D.length)account(last+1,until)}
else if(a.path.at(-1)===a.floor.at(-1))ev.lost++;
else{const k=a.rounds?.length??0,from=D[i+(k?a.rounds[k-1]:0)][0],j=i+a.path.length-1;ev[st[k]?.max&&D[j][0]>=addDays(from,st[k].max)?'late':'idle']++}}}
const n=e.Y.length||1,per=o=>{for(const k in o)o[k]/=n;return o},paid=e.Y.reduce((q,y)=>q+y.ev.filter(x=>x[2]=='evaluation'||x[2]=='month').length,0),bought=e.Y.reduce((q,y)=>q+y.ev.filter(x=>x[2]=='evaluation'||x[2]=='reset').length,0);
return{n:e.Y.length,net:e.Y.reduce((q,y)=>q+y.net,0)/n,mid:e.mid,months:bought?paid/bought:0,money:per(money),ev:per(ev),fund:per(fund),inst,fixed,idles:!!R.some(r=>r.idle||r.funded?.idle)||!R.length&&!inst&&FUND.idle<Infinity,limit:st.some(x=>x.max)}})()`

export const fees = (w: Why) => -(w.money.evaluation + w.money.reset + w.money.month + w.money.activation + w.money.account)

/** The main reason in one sentence. It only says what the numbers show. quiet: the switch Quiet weeks is off, so it can be offered. */
export function reason(w: Why, $: (v: number) => string, quiet: boolean): string {
  const cost = fees(w), paid = w.money.payout, net = Math.round(w.net * 100) / 100
  if (!cost && !paid) return 'No account is bought in these stretches.'
  if (net > 0) return w.mid > 0 ? `It earns money: payouts of ${$(paid)} in an average year are more than the ${$(cost)} in fees.`
    : `It earns money on average, but the median year ${w.mid < 0 ? `loses ${$(-w.mid)}` : 'only comes out even'}: the better years carry the average.`
  if (!net) return 'In an average year the payouts and the fees come out even.'
  if (w.mid > 0) return `The median year earns ${$(w.mid)}, but the average year loses ${$(-net)}: the bad years outweigh the good ones.`
  const monthly = !!w.money.month && -w.money.month >= cost / 2
  const waiting = () => `Monthly fees are the main cost: each evaluation is paid for ${w.months.toFixed(1)} months on average, and the further months alone are ${$(-w.money.month)} of the ${$(cost)} spent, against ${$(paid)} paid out.`
  // Half a year or more of fees for each evaluation: the waiting itself is what costs.
  if (monthly && w.months >= 6) return waiting()
  const { ev, fund } = w, evDone = ev.pass + ev.lost + ev.idle + ev.late, fundDone = fund.paid + fund.lost + fund.idle
  // A stage is the reason only when it was decided often enough to say so: at least one account in two years.
  const passes = w.inst || evDone < 0.5 ? 1 : ev.pass / evDone, pays = w.fixed || fundDone < 0.5 ? 1 : fund.paid / fundDone
  const hint = quiet ? ' (switch Quiet weeks in the sidebar to see the difference)' : ''
  if (passes < 0.5) {
    const [n, text] = ([[ev.lost, 'hit the loss limit'], [ev.idle, 'were closed for not trading'], [ev.late, 'ran out of time']] as const).reduce((a, b) => (b[0] > a[0] ? b : a))
    const after = !w.inst && !w.fixed && fundDone >= 0.25 && fund.paid / fundDone < 0.5 ? `, and most funded accounts that followed got no payout either` : ''
    return `Only ${pc(passes)} of the evaluations that ended passed; ${pc(n / evDone)} ${text}${after}${n === ev.idle ? hint : ''}.`
  }
  if (pays < 0.5) {
    const ends = [fund.lost && `${pc(fund.lost / fundDone)} were lost`, fund.idle && `${pc(fund.idle / fundDone)} closed for not trading`].filter(Boolean).join(' and ')
    return `${w.inst ? 'Most accounts never get paid' : 'Evaluations pass, but most funded accounts never get paid'}: of those paid or closed, ${ends} before a first payout${fund.idle >= fund.lost ? hint : ''}.`
  }
  if (monthly) return waiting()
  return paid ? `The payouts, ${$(paid)} in an average year, are smaller than the ${$(cost)} in fees.` : `Nothing is paid out in any of these stretches, so the ${$(cost)} in fees of an average year is lost.`
}

/** Rounds the parts so that they still add up to the rounded total. unit: 1, or 0.01 where cents matter. */
export function settle(parts: number[], unit = 1) {
  const exact = parts.map((v) => v / unit), out = exact.map(Math.floor)
  let left = Math.round(exact.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0)
  for (const [, i] of exact.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0])) if (left-- > 0) out[i]++
  return out.map((v) => (unit === 1 ? v : Math.round(v) / Math.round(1 / unit)))
}
