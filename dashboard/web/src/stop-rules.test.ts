import { describe, expect, it } from 'vitest'
import { status } from './stop-rules'

const rule = { made: '2026-12-24', trades: 100, stop: 1000, watch: 600, quiet: 3 }
describe('stop rule', () => {
  it('is normal with no days', () => expect(status(rule, [])).toEqual({ drop: 0, worst: 0, since: 0, state: 'normal' }))
  it('counts a loss from day one as a drop', () => expect(status(rule, [-700])).toEqual({ drop: 700, worst: 700, since: 1, state: 'watch' }))
  it('stays stop after the result recovers', () => expect(status(rule, [-1100, 2000])).toEqual({ drop: 0, worst: 1100, since: 0, state: 'stop' }))
  it('watches when there is no new high for longer than quiet', () => {
    expect(status(rule, [100, -10, 0, 0])!.state).toBe('normal')
    expect(status(rule, [100, -10, 0, 0, 0])).toMatchObject({ since: 4, state: 'watch' })
  })
  it('goes back from watch to normal', () => expect(status(rule, [500, -700, 800])).toMatchObject({ drop: 0, worst: 700, state: 'normal' }))
  it('counts a drop exactly on the level', () => {
    expect(status(rule, [-600])!.state).toBe('watch')
    expect(status(rule, [300, -999])!.state).toBe('watch')
    expect(status(rule, [0.1, 0.2, -1000])!.state).toBe('stop')
  })
  it('has no state without levels', () => expect(status({ made: '2026-12-24', trades: 12 }, [-5000])).toBeNull())
})
