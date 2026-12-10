import { describe, expect, it } from 'vitest'
import { chartDay } from './compressedChartTimeline'
import {
  compactCalendarChartHistory,
  calendarChartSlots,
  calendarChartSummary,
} from './calendarChartHistory'

const point = (date: string, value: number, estimated = false) => ({
  date,
  value,
  estimated,
  title: date,
})

describe('mobile chart history', () => {
  it('keeps the active week daily across a year rollover without splitting a week', () => {
    const slots = calendarChartSlots(
      chartDay('2025-11-29'),
      chartDay('2026-01-03'),
      chartDay('2026-01-03'),
      new Set(['month:2025-11-01', 'month:2025-12-01']),
    )
    expect(
      slots.slice(-6).map(({ start, end, period }) => [start, end, period]),
    ).toEqual(
      Array.from({ length: 6 }, (_, index) => {
        const date = chartDay('2025-12-29') + index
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

  it('uses the standard monthly tooltip for a summary of interpolated days', () => {
    const [summary] = calendarChartSummary(
      [point('2026-11-02', 70, true), point('2026-11-03', 74, true)],
      {
        weeklySummary: 'month:2026-11-01',
        weeklyStart: '2026-11-02',
        weeklyEnd: '2026-11-29',
        monthlySummary: true,
      },
    )
    expect(summary).toMatchObject({
      estimated: true,
      value: 72,
      markerLabel: 'Monthly average 72 kg · 02.11.2026 – 29.11.2026',
    })
  })

  it('averages distinct actuals and collapses even singleton weeks', () => {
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
      compactCalendarChartHistory(
        records,
        calendarChartSlots(
          chartDay('2026-09-01'),
          chartDay('2026-10-30'),
          chartDay('2026-10-30'),
          new Set(expanded),
        ),
      )[0].points
    expect(compact()[0]).toMatchObject({
      monthlySummary: true,
      value: 82,
      weeklyEnd: '2026-09-27',
    })
    expect(compact('month:2026-09-01')[0]).toMatchObject({
      monthlySummary: false,
      value: 81,
      weeklyEnd: '2026-09-06',
    })
    const daily = compact('month:2026-09-01', 'week:2026-08-31')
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
