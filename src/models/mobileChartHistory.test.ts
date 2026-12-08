import { describe, expect, it } from 'vitest'
import { chartDay } from './compressedChartTimeline'
import {
  compactMobileChartHistory,
  mobileChartSlots,
} from './mobileChartHistory'

const point = (date: string, value: number, estimated = false) => ({
  date,
  value,
  estimated,
  title: date,
})

describe('mobile chart history', () => {
  it('keeps seven calendar days daily across a year rollover and splits weeks at month edges', () => {
    const slots = mobileChartSlots(
      chartDay('2025-11-29'),
      chartDay('2026-01-03'),
      chartDay('2026-01-03'),
      new Set(['month:2025-11-01', 'month:2025-12-01']),
    )
    expect(
      slots.slice(-7).map(({ start, end, period }) => [start, end, period]),
    ).toEqual(
      Array.from({ length: 7 }, (_, index) => {
        const date = chartDay('2025-12-28') + index
        return [date, date, undefined]
      }),
    )
    expect(slots[0]).toMatchObject({
      end: chartDay('2025-11-30'),
      key: 'week:2025-11-24',
    })
    expect(slots[1]).toMatchObject({
      start: chartDay('2025-12-01'),
      key: 'week:2025-12-01',
    })
    for (let i = 1; i < slots.length; i++)
      expect(slots[i].start).toBe(slots[i - 1].end + 1)
  })

  it('averages only distinct actuals, expands month then week, and leaves singleton actuals intact', () => {
    const records = [
      {
        id: 'one',
        color: 'red',
        points: [
          point('2026-09-01', 80),
          point('2026-09-01', 999, true),
          point('2026-09-02', 500, true),
          point('2026-09-03', 82),
          point('2026-09-08', 84),
          point('2026-10-01', 86),
          point('2026-10-27', 88, true),
          point('2026-10-30', 90),
        ],
      },
    ]
    const compact = (...expanded: string[]) =>
      compactMobileChartHistory(
        records,
        mobileChartSlots(
          chartDay('2026-09-01'),
          chartDay('2026-10-30'),
          chartDay('2026-10-30'),
          new Set(expanded),
        ),
      )[0].points
    expect(compact()[0]).toMatchObject({
      monthlySummary: true,
      value: 82,
      weeklyEnd: '2026-09-30',
    })
    expect(compact('month:2026-09-01')[0]).toMatchObject({
      monthlySummary: false,
      value: 81,
      weeklyEnd: '2026-09-06',
    })
    const daily = compact('month:2026-09-01', 'week:2026-09-01')
    expect(daily.map(({ date }) => date)).toEqual([
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-08',
      '2026-10-01',
      '2026-10-27',
      '2026-10-30',
    ])
    expect(daily[0].value).toBe(80)
    expect(daily[1].estimated).toBe(true)
  })
})
