// Where the money of an average 12 months goes, on the Payouts page. The numbers and the sentence come from payout-why.ts.
import { hasIdle, tone, useApp } from './app'
import { useCalc } from './calc'
import { Rows } from './components/prop-parts'
import { AsyncNotice, Muted, Panel } from './components/ui'
import { reason, settle, WHY, type Why } from './payout-why'
import type { Funded } from './prop-money'
import { cash } from './prop-terms'

/** Accounts in an average year. */
const count = (v: number) => (v && v < 0.05 ? '<0.1' : v.toFixed(1))

function Part(props: { title: string; rows: Parameters<typeof Rows>[0]['rows'] }) {
  return (
    <div>
      <h3 className="mb-1 text-xs text-neutral-400">{props.title}</h3>
      <Rows rows={props.rows} />
    </div>
  )
}

export function WhereMoney({ funded }: { funded: Funded | null }) {
  const { set, plan } = useApp(), $ = cash(plan), state = useCalc<Why>(funded && WHY, { ...funded })
  if (state.status !== 'done') return <Panel title="Where the money goes">{state.status === 'error' ? <AsyncNotice state={state} what="the split" errorTitle="The split could not be worked out" /> : <Muted>Working out where the money goes</Muted>}</Panel>
  const d = state.data, k = d.money, unit = plan.k < 0.1 ? 0.01 : 1
  // Rounded so that the lines on screen add up to the average exactly.
  const [payout, evaluation, reset, month, activation, account] = settle([k.payout, k.evaluation, k.reset, k.month, k.activation, k.account], unit)
  const net = settle([payout + evaluation + reset + month + activation + account], unit)[0]
  const w: Why = { ...d, net, money: { payout, evaluation, reset, month, activation, account } }
  const line = (name: string, v: number): [string, string] | false => !!v && [name, $(v, true)]
  const of = (name: string, v: number, show = true): [string, string] | false => show && [name, count(v)]
  return (
    <div className={'transition-opacity ' + (state.busy ? 'opacity-50' : '')}>
      <Panel title="Where the money goes" subtitle="Averages over the same 12-month stretches. The first number above is the median year.">
        <p className="mb-4 max-w-[95ch] text-base text-pretty text-neutral-100">{reason(w, $, set.keep === '0' && hasIdle(plan))}</p>
        <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2 xl:grid-cols-3 [&_dd]:whitespace-nowrap">
          <Part title="Money in an average year" rows={[
            ['Payouts received', $(payout, true)],
            line(month ? 'Evaluations, first month' : 'Evaluations', evaluation),
            line('Resets', reset),
            line('Further monthly fees', month),
            line('Activation fees', activation),
            line('Account prices', account),
            ['Average after fees', $(net, true), tone(net) || 'text-neutral-100'],
          ]} />
          {!d.inst && <Part title="Evaluations in an average year" rows={[
            of(d.fixed ? 'Passed and paid' : 'Passed', d.ev.pass),
            of('Failed by losing', d.ev.lost),
            of('Closed for not trading', d.ev.idle, d.idles),
            of('Out of time', d.ev.late, d.limit),
            of('Still open when the year ends', d.ev.open),
          ]} />}
          {!d.fixed && <Part title={d.inst ? 'Accounts in an average year' : 'Funded accounts in an average year'} rows={[
            of('Paid out at least once', d.fund.paid),
            of('Lost before a first payout', d.fund.lost),
            of('Closed for not trading before one', d.fund.idle, d.idles),
            of('No payout yet when the year ends', d.fund.open),
          ]} />}
        </div>
      </Panel>
    </div>
  )
}
