import { describe, expect, it } from 'vitest'
import { blocks, CLOSE, inView, labels, lines, OPEN, span, store, type Day } from './levels'

const start = 1710712800 // 18:00 New York, March 17, 2024
const day: Day = { d: '2024-03-18', start, pdh: 100, pdl: 90, onh: 105, onl: 95, vwap: Array.from({ length: 276 }, (_, i) => (i ? 90 + i / 100 : null)) }
const bars = (res: number, from = 0, to = 1380 * 60) => Array.from({ length: (to - from) / res }, (_, i) => start + from + i * res)
const of = (all: ReturnType<typeof lines>, kind: string) => all.filter((l) => l.kind === kind)

describe('levels', () => {
  it('asks in blocks that hold the view and fit the server', () => {
    const k = blocks(start, start + 14 * 86400)
    expect(span(k[0]).a <= '2024-03-17').toBe(true)
    expect(span(k.at(-1)!).z >= '2024-04-01').toBe(true)
    expect((Date.parse(span(k[0]).z) - Date.parse(span(k[0]).a)) / 864e5).toBe(55)
  })
  it('asks for a block once, and again after a failure', async () => {
    let n = 0, fail = true
    const get = store(async () => { n++; if (fail) throw new Error('no'); return [day] })
    expect(await get(start, start + 3600)).toEqual([])
    fail = false
    expect(await get(start, start + 3600)).toEqual([day])
    await get(start, start + 3600)
    expect(n).toBe(2)
  })
  it('never draws a level before it was known', () => {
    const all = lines(day, bars(1800))
    expect(of(all, 'pdh')[0].points.map((p) => p.time)).toEqual([start, start + CLOSE - 1800])
    expect(of(all, 'onh')[0].points[0].time).toBe(start + OPEN)
    for (const p of of(all, 'vwap')[0].points) expect(p.price).toBe(day.vwap[(p.time - start) / 300])
    expect(of(all, 'vwap')[0].points[0].time).toBe(start + 1800)
  })
  it('starts at 09:30 on New York candles and takes every fifth 1-minute candle', () => {
    const all = lines(day, bars(60, OPEN, CLOSE))
    expect(all.every((l) => l.points[0].time === start + OPEN)).toBe(true)
    expect(of(all, 'vwap')[0].points).toHaveLength((CLOSE - OPEN) / 300)
  })
  it('draws nothing for what is not known', () => {
    const all = lines({ ...day, pdh: null, pdl: null, vwap: day.vwap.map((v, i) => (i === 100 ? null : v)) }, bars(300))
    expect(of(all, 'pdh')).toHaveLength(0)
    expect(of(all, 'pdl')).toHaveLength(0)
    expect(of(all, 'vwap')).toHaveLength(2)
    expect(lines(day, [])).toEqual([])
  })
  it('counts the days with candles in view', () => {
    const next = { ...day, start: start + 86400 }
    expect(inView([day, next], bars(1800), start, start + 3 * 86400)).toEqual([day])
    expect(inView([day, next], bars(1800), start + 86400, start + 2 * 86400)).toEqual([])
  })
  it('keeps the labels in the picture', () => {
    const all = lines(day, bars(1800)), until = start + OPEN + 3600
    expect(labels(all, 0.01, until).every((l) => l.time === until)).toBe(true)
    expect(labels(all, 0.01, start + 3600).map((l) => l.text).sort()).toEqual(['Prev. high', 'Prev. low', 'VWAP'])
    expect(labels(all, 0.01, start - 1)).toEqual([])
  })
  it('gives close levels one label', () => {
    const all = lines({ ...day, onh: 100.5 }, bars(1800))
    expect(labels(all, 0.01).map((l) => l.text)).toContain('Prev. high')
    expect(labels(all, 1).map((l) => l.text)).toContain('Night high / Prev. high')
  })
})
