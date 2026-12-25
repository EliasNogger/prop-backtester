import { expect, test } from 'vitest'
import type { Settings, StrategyInfo } from './app'
import { doubts, plainOf, separatePeriods, side, switchesOn, verdict, type Result } from './holds'

const info = (periods: object[]) => ({ periods, first: '2010-01-04', end: '2026-12-22' }) as unknown as StrategyInfo
const set = { acc: 'prop', s: 'x', plan: 'ts50', per: 'O', sz: '4', risk: '0', slip: '0', stop: '250', pay: 's', fee: 's', keep: '1', deal: '1', news: '1', cut: '0' } as Settings
const r = (now: number, plain: number, flip = 0.3): Result => ({ n: 500, est: 0, now: { pass: now, flip, open: 0, days: 10 }, plain: { pass: plain, flip, open: 0, days: 10 } })

test('only separate periods', () => {
  const list = [
    { id: 'O', from: '2023-01-01', to: '2026-08-06' }, { id: 'B', from: '2018-01-01', to: '2022-12-31' }, { id: 'W', from: '2017-01-01', to: '2022-12-31' },
    { id: 'C', from: '2010-01-01', to: '2022-12-31', combo: true }, { id: 'T', all: true },
  ]
  expect(separatePeriods(info(list)).map((p) => p.id)).toEqual(['B', 'O'])
})
test('every switch that is on is turned off in the plain version, also a new one', () => {
  expect(switchesOn(set)).toEqual(['stop'])
  expect(plainOf({ ...set, cut: '1' })).toMatchObject({ stop: '0', cut: '0', keep: '1', news: '1', sz: '4' })
  expect(switchesOn({ ...set, stop: '0', added: '1' } as Settings)).toEqual(['added'])
})
test('which periods count', () => {
  expect(doubts(1000, r(0.5, 0.4))).toEqual([])
  expect(doubts(137, { ...r(0.5, 0.4), n: 80, est: 1 })).toEqual(['too few start days', 'under a year', 'partly estimated'])
  expect(doubts(1000, { n: 500, est: 0, now: { pass: 0.5, flip: 0.3, open: 0.3, days: 9 }, plain: { pass: 0.4, flip: 0.3, open: 0, days: 9 } })).toEqual(['many accounts still open'])
})
test('ten points', () => {
  expect([side(0.4, 0.3), side(0.399, 0.3), side(0.2, 0.3)]).toEqual([1, 0, -1])
})
test('verdict', () => {
  const say = (list: Result[], what = 'the $250 daily limit') => verdict(list, what, 'pass chance')
  expect(say([r(0.66, 0.38), r(0.05, 0.05), r(0.2, 0.18)])).toBe('The $250 daily limit helps in 1 of 3 periods, so it may be luck.')
  expect(say([r(0.6, 0.4), r(0.5, 0.3)])).toBe('The $250 daily limit helps in both periods.')
  expect(say([r(0.6, 0.4), r(0.3, 0.5)])).toBe('The $250 daily limit helps in 1 of 2 periods and hurts in 1, so it depends on the years.')
  expect(say([r(0.42, 0.4)])).toBe('The $250 daily limit changes the pass chance by less than 10 points in the one period that can be judged, which is no more than noise.')
  expect(say([r(0.6, 0.4)])).toBe('The $250 daily limit helps in the one period that can be judged, so nothing confirms it.')
  expect(say([])).toBe('No period is long and complete enough to judge this.')
  expect(say([r(0.6, 0.6), r(0.1, 0.1)], '')).toBe('The pass chance beats the coin flip by 10 points or more in only 1 of 2 periods and is that far below it in 1.')
})
