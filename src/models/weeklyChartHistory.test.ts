import { expect, it } from 'vitest'
import { compactWeeklyHistory } from './weeklyChartHistory'
import type { SharedChartSeries } from '../components/SharedWeightChart'

const series = (
  dates: [string, number, boolean?][],
  id = 'owner',
): SharedChartSeries => ({
  id,
  color: 'green',
  points: dates.map(([date, value, estimated]) => ({
    date,
    value,
    estimated,
    title: date,
  })),
})

it('keeps one-date buckets as actual points and excludes estimated weights', () => {
  const input = [
    series([
      ['2026-11-01', 80],
      ['2026-11-02', 82],
      ['2026-11-03', 200, true],
      ['2026-11-04', 84],
    ]),
    series([['2026-11-10', 70]], 'member'),
  ]
  const result = compactWeeklyHistory(input, new Set())
  expect(result[0].points.map((point) => point.value)).toEqual([80, 82, 84])
  expect(result[0].points.map((point) => point.weeklySummary)).toEqual([
    undefined,
    undefined,
    undefined,
  ])
  expect(result[0].points[1].title).toBe('2026-11-02')
  expect(input[0].points).toHaveLength(4)
})

it('does not turn a singleton older date into an expandable weekly average', () => {
  const input = [
    series([
      ['2026-11-23', 90],
      ['2026-11-30', 89],
    ]),
  ]

  const result = compactWeeklyHistory(input, new Set())
  expect(result[0].points).toEqual(input[0].points)
  expect(result[0].points[0]).not.toHaveProperty('weeklySummary')
})

it('averages sparse actual records without filling empty weeks and restores original points', () => {
  const input = [
    series([
      ['2025-12-29', 80],
      ['2026-01-01', 82],
      ['2026-01-02', 900, true],
      ['2026-02-01', 75],
    ]),
  ]
  const result = compactWeeklyHistory(input, new Set())
  expect(result[0].points).toHaveLength(2)
  expect(result[0].points[0].value).toBe(81)
  expect(result[0].points[0].tooltip).toBe(
    'Weekly average 81 kg · 29.12.2025 – 04.01.2026',
  )
  expect(result[0].points[0].title).toBe(result[0].points[0].tooltip)
  expect(result[0].points[0].markerLabel).toBe(result[0].points[0].tooltip)
  const expanded = compactWeeklyHistory(input, new Set(['owner:2025-12-29']))
  expect(expanded[0].points).toEqual(input[0].points)
})

it('keeps singleton weeks daily across DST and never summarizes estimates', () => {
  const input = [
    series([
      ['2026-03-20', 81],
      ['2026-03-22', 80],
      ['2026-03-23', 83],
      ['2026-03-29', 82],
      ['2026-03-30', 100, true],
      ['2026-04-20', 78],
    ]),
  ]
  const result = compactWeeklyHistory(input, new Set())
  expect(result[0].points.map((point) => point.weeklySummary)).toEqual([
    'owner:2026-03-16',
    'owner:2026-03-23',
    undefined,
  ])
  expect(compactWeeklyHistory([], new Set())).toEqual([])
})
