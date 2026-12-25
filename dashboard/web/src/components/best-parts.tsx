// The dot-and-tick mark of the Best strategy page.
import { pc } from '../app'

/** Pass chance (dot) and coin flip (tick) on one line from 0 to 100%, as on Compare. Green or red from 10 points apart. */
export function Marks({ pass, coin }: { pass: number; coin: number }) {
  const d = pass - coin, at = (v: number) => ({ left: `${100 * v}%` })
  return (
    <span role="img" aria-label={`${pc(pass)} against ${pc(coin)} for the coin flip`} title={`${pc(pass)} against ${pc(coin)} for the coin flip`} className="relative inline-block h-3 w-14 align-middle xl:w-18">
      <span className="absolute inset-x-0 top-1/2 h-px bg-neutral-700" />
      <span className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-neutral-500" style={at(coin)} />
      <span className={'absolute top-0.5 size-2 -translate-x-1/2 rounded-full ' + (d >= 0.1 ? 'bg-emerald-300' : d <= -0.1 ? 'bg-red-300' : 'bg-neutral-200')} style={at(pass)} />
    </span>
  )
}
