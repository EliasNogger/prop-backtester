// Luck: the same rules on price histories with the patterns shuffled out.
import { pc, useApp } from '../../app'
import { Panel, Stat } from '../../components/ui'
import type { Robust } from '../../robust'
import { count, Histogram, two, type Mark } from '../../robust-charts'
import { RobustPage, VerdictLine } from '../../robust-parts'

export default function Luck() {
  return <RobustPage need="shuffle">{(d) => <Page d={d} />}</RobustPage>
}

function Page({ d }: { d: Robust }) {
  const { catalog } = useApp(), s = d.shuffle!, own = d.own?.pf ?? null
  const marks: Mark[] = [
    { v: 1, label: 'Break-even 1.00', dash: '5 4' },
    { v: s.middle, label: `Middle ${two(s.middle)}`, dash: '2 3' },
    { v: s.top, label: `Top 5% from ${two(s.top)}`, dash: '6 3' },
    ...(own == null ? [] : [{ v: own, label: `Your version ${two(own)}`, strong: true }]),
  ]
  return (
    <>
      <VerdictLine data={d} check="shuffle">
        {count(s.beat)} of {count(s.done)} shuffled markets did as well.{d.verdicts.shuffle === 'fails' && ' On this test the result cannot be told from a coin flip.'}
      </VerdictLine>

      <Panel title="Profit factor on shuffled prices" subtitle={`The grey bars are the same rules on ${count(s.done)} shuffled markets. The further your version stands to the right of them, the harder its result is to get by luck.`}>
        <div className="mb-5 grid grid-cols-2 gap-4 md:grid-cols-5">
          <Stat label="Your version, real prices" value={two(own)} sub={own == null ? 'no losing trade, so no profit factor' : 'profit factor'} />
          <Stat label="Middle shuffled market" value={two(s.middle)} sub="half did better" />
          <Stat label="Top 5% of shuffled markets" value={two(s.top)} sub="and above" />
          <Stat label="Did as well as yours" value={count(s.beat)} sub={`of ${count(s.done)}`} />
          <Stat label="Chance by luck" value={pc(s.chance, 1)} sub="holds at 1% or less" />
        </div>
        <Histogram values={s.pf} range={[...s.pf, 1, s.top, ...(own == null ? [] : [own])]} marks={marks} xLabel="Profit factor" noun="Markets" height={400} parts={50} />
      </Panel>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="How this is made">
          <p className="max-w-[70ch] text-neutral-300">
            In each shuffled market the minutes are swapped between days. A minute stays at its own time of day, so the size of the moves, the busy and quiet hours and the calm and wild weeks stay as they were. The patterns from one minute to the next are gone. Then your rules trade it with the same settings and costs.
          </p>
          {s.done < d.runs && <p className="mt-2 text-xs text-neutral-500">{count(d.runs - s.done)} of the {count(d.runs)} markets gave too few trades and are left out.</p>}
        </Panel>
        <Panel title="How much this proves">
          <p className="max-w-[70ch] text-neutral-300">
            There are {count(catalog.strategies.length)} strategies in the menu. With that many, a result that only one in a hundred shuffled markets reach can turn up by accident. A strategy just under the limit proves little. One that no shuffled market came near says more, but it is still a look at the past.
          </p>
        </Panel>
      </div>
    </>
  )
}
