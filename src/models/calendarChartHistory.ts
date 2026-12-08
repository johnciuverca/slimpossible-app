import type {
  SharedChartPoint,
  SharedChartSeries,
} from '../components/SharedWeightChart'
import { provisionalWeekDates } from './provisionalGroupLeader'
import { formatChartDate } from './chartDate'
import { chartDate, chartDay, type ChartSlot } from './compressedChartTimeline'

type SummaryPeriod = 'month' | 'week'
type CalendarSlot = ChartSlot & { period?: SummaryPeriod; key?: string }

export function calendarChartSlots(
  first: number,
  last: number,
  today: number,
  expanded: ReadonlySet<string>,
  monthly = true,
): CalendarSlot[] {
  const cutoff = chartDay(
    provisionalWeekDates(chartDate(today)).currentWeekStart,
  )
  const currentMonth = chartDate(today).slice(0, 7)
  const slots: CalendarSlot[] = []
  const visibleLast = Math.min(last, today)
  for (let start = first; start <= visibleLast;) {
    const { currentWeekStart, currentWeekEnd } = provisionalWeekDates(
      chartDate(start),
    )
    const sunday = chartDay(currentWeekEnd)
    // Keep a Monday–Sunday week intact. Its Sunday selects its parent month.
    const month = currentWeekEnd.slice(0, 7)
    const nextMonth = new Date(`${month}-01T00:00:00Z`)
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1)
    const monthEnd = nextMonth.getTime() / 86400000 - 1
    const lastSunday = monthEnd - new Date(monthEnd * 86400000).getUTCDay()
    const monthKey = `month:${month}-01`
    const weekKey = `week:${currentWeekStart}`
    let slot: CalendarSlot = { start, end: start, weekly: false }
    if (start < cutoff) {
      if (monthly && month < currentMonth && !expanded.has(monthKey)) {
        slot = {
          start,
          end: Math.min(visibleLast, cutoff - 1, lastSunday),
          weekly: true,
          period: 'month',
          key: monthKey,
        }
      } else if (!expanded.has(weekKey)) {
        slot = {
          start,
          end: Math.min(visibleLast, sunday),
          weekly: true,
          period: 'week',
          key: weekKey,
        }
      }
    }
    slots.push(slot)
    start = slot.end + 1
  }
  return slots
}

const weight = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

export function calendarChartSummary(
  points: SharedChartPoint[],
  summary: {
    weeklySummary: string
    weeklyStart: string
    weeklyEnd: string
    monthlySummary?: boolean
  },
): SharedChartPoint[] {
  const byDate = new Map<string, SharedChartPoint>()
  for (const point of points) {
    if (
      !byDate.has(point.date) ||
      (byDate.get(point.date)?.estimated && !point.estimated)
    )
      byDate.set(point.date, point)
  }
  const unique = [...byDate.values()]
  if (!unique.length) return []
  const actuals = unique.filter((point) => !point.estimated)
  const estimated = actuals.length === 0
  const sample = estimated ? unique : actuals
  const value =
    sample.reduce((sum, point) => sum + point.value, 0) / sample.length
  const dateRange = `${formatChartDate(summary.weeklyStart)} – ${formatChartDate(summary.weeklyEnd)}`
  const period = summary.monthlySummary ? 'Monthly' : 'Weekly'
  const kind = estimated ? 'Estimated ' + period.toLowerCase() : period
  const tooltip = `${kind} average ${weight.format(value)} kg · ${dateRange}`
  return [
    {
      ...summary,
      date: sample[0].date,
      estimated,
      value,
      title: tooltip,
      tooltip,
      markerLabel: tooltip,
      label: weight.format(value),
    },
  ]
}

export function compactCalendarChartHistory(
  series: SharedChartSeries[],
  slots: CalendarSlot[],
): SharedChartSeries[] {
  return series.map((member) => {
    const byDate = new Map<number, SharedChartPoint>()
    for (const point of member.points) {
      const date = chartDay(point.date)
      if (
        !byDate.has(date) ||
        (byDate.get(date)?.estimated && !point.estimated)
      )
        byDate.set(date, point)
    }
    const points = slots.flatMap((slot) => {
      if (!slot.period || !slot.key) {
        const point = byDate.get(slot.start)
        return point ? [point] : []
      }
      const plottedPoints: SharedChartPoint[] = []
      for (let date = slot.start; date <= slot.end; date++) {
        const point = byDate.get(date)
        if (point) plottedPoints.push(point)
      }
      return calendarChartSummary(plottedPoints, {
        weeklySummary: slot.key,
        weeklyStart: chartDate(slot.start),
        weeklyEnd: chartDate(slot.end),
        monthlySummary: slot.period === 'month',
      })
    })
    return { ...member, points }
  })
}
